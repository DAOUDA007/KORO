import { withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import * as videos from '../repositories/video.repository.js';
import * as offers from '../repositories/offer.repository.js';
import * as cache from './cache.service.js';
import { decodeCursor, isTimeIdCursor, paginate, UUID_RE } from '../utils/cursor.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { VIEW_DEDUP_SECONDS } from '../utils/constants.js';

const FEED_VERSION_KEY = 'feed:version';

// --- Cache du feed -------------------------------------------------------
// Invalidation par version : publier, modifier ou supprimer une vidéo
// incrémente feed:version. Les anciennes clés ne sont plus jamais lues et
// expirent seules (TTL court), sans SCAN ni DEL en masse.

export async function invalidateFeed() {
  await cache.incr(FEED_VERSION_KEY);
}

function feedCacheKey(version, { city, category, limit, cursor }) {
  return `feed:v${version}:${(city ?? '*').toLowerCase()}:${category ?? '*'}:${limit}:${cursor ?? 'first'}`;
}

const isFeedCursor = (v) =>
  typeof v?.a === 'string' && !Number.isNaN(Date.parse(v.a)) && typeof v?.s === 'number' && Number.isFinite(v.s) && UUID_RE.test(v?.id ?? '');

async function computeFeedPage({ city, category, limit, cursor }) {
  const decoded = decodeCursor(cursor, isFeedCursor);
  // Ancre figée au premier chargement : l'ordre reste stable pendant tout le défilement
  const anchor = decoded?.a ?? new Date().toISOString();
  const rows = await videos.feedPage({ anchor, city, category, cursor: decoded, limit });
  const { items, nextCursor } = paginate(rows, limit, (last) => ({ a: anchor, s: last.score, id: last.id }));
  return { items: items.map(videos.toVideo), nextCursor };
}

/** Ajoute l'état propre au spectateur (like, abonnement) à une page partagée. */
async function decorate(items, viewerId) {
  const [liked, followed] = await Promise.all([
    videos.likedAmong(viewerId, items.map((v) => v.id)),
    videos.followedAmong(viewerId, [...new Set(items.map((v) => v.creator.id))]),
  ]);
  return items.map((v) => ({
    ...v,
    viewer: { liked: liked.has(v.id), followingCreator: followed.has(v.creator.id), isOwner: viewerId === v.creator.id },
  }));
}

export async function getFeed({ city, category, limit, cursor }, viewerId) {
  const version = await cache.getNumber(FEED_VERSION_KEY, 0);
  const key = feedCacheKey(version, { city, category, limit, cursor });

  let page = await cache.getJson(key);
  const cached = Boolean(page);
  if (!page) {
    page = await computeFeedPage({ city, category, limit, cursor });
    await cache.setJson(key, page, env.FEED_CACHE_TTL_SECONDS);
  }
  return { items: await decorate(page.items, viewerId), nextCursor: page.nextCursor, cached };
}

export async function getVideo(id, viewerId) {
  const row = await videos.findById(id);
  if (!row || (!row.is_published && row.creator_id !== viewerId)) throw notFound('Vidéo introuvable', 'VIDEO_NOT_FOUND');
  const [video] = await decorate([videos.toVideo(row)], viewerId);
  return video;
}

export async function listCreatorVideos(creatorId, { cursor, limit }, viewerId) {
  const decoded = decodeCursor(cursor, isTimeIdCursor);
  const rows = await videos.listByCreator(creatorId, { cursor: decoded, limit, includeUnpublished: viewerId === creatorId });
  const { items, nextCursor } = paginate(rows, limit, (last) => ({ t: last.cursor_t, id: last.id }));
  return { items: await decorate(items.map(videos.toVideo), viewerId), nextCursor };
}

// --- Publication -----------------------------------------------------------

async function assertOwnOffer(offerId, user, client) {
  if (!offerId) return;
  const offer = await offers.findById(offerId, client);
  if (!offer) throw badRequest('Offre introuvable', undefined, 'OFFER_NOT_FOUND');
  if (offer.merchant_id !== user.id && user.role !== 'admin') {
    throw forbidden('Vous ne pouvez épingler que vos propres offres', 'OFFER_NOT_OWNED');
  }
}

export async function publish(user, input) {
  // Sans variantes déclarées, la source d'origine sert pour toutes les résolutions
  const sources = input.sources?.length ? input.sources : [{ height: 720, url: input.videoUrl }];
  const id = await withTransaction(async (client) => {
    await assertOwnOffer(input.offerId, user, client);
    const videoId = await videos.insert(user.id, { ...input, sources }, client);
    await videos.adjustCreatorVideoCount(user.id, 1, client);
    return videoId;
  });
  await invalidateFeed();
  return getVideo(id, user.id);
}

async function loadOwned(videoId, user, client) {
  const video = await videos.findRaw(videoId, client);
  if (!video) throw notFound('Vidéo introuvable', 'VIDEO_NOT_FOUND');
  if (video.creator_id !== user.id && user.role !== 'admin') throw forbidden('Cette vidéo ne vous appartient pas', 'NOT_OWNER');
  return video;
}

export async function updateVideo(user, videoId, changes) {
  await withTransaction(async (client) => {
    const video = await loadOwned(videoId, user, client);
    if (changes.offerId) await assertOwnOffer(changes.offerId, { ...user, id: video.creator_id }, client);
    await videos.update(videoId, changes, client);
  });
  await invalidateFeed();
  return getVideo(videoId, user.id);
}

export async function deleteVideo(user, videoId) {
  await withTransaction(async (client) => {
    const video = await loadOwned(videoId, user, client);
    await videos.remove(videoId, client);
    await videos.adjustCreatorVideoCount(video.creator_id, -1, client);
  });
  await invalidateFeed();
}

// --- Interactions ----------------------------------------------------------

async function assertVisible(videoId, client) {
  const video = await videos.findRaw(videoId, client);
  if (!video || !video.is_published) throw notFound('Vidéo introuvable', 'VIDEO_NOT_FOUND');
  return video;
}

export async function like(userId, videoId) {
  return withTransaction(async (client) => {
    await assertVisible(videoId, client);
    const created = await videos.insertLike(userId, videoId, client);
    const likes = created
      ? await videos.bumpCounter(videoId, 'likes_count', 1, client)
      : (await videos.findRaw(videoId, client)).likes_count;
    return { liked: true, likes };
  });
}

export async function unlike(userId, videoId) {
  return withTransaction(async (client) => {
    const removed = await videos.deleteLike(userId, videoId, client);
    const video = await videos.findRaw(videoId, client);
    if (!video) throw notFound('Vidéo introuvable', 'VIDEO_NOT_FOUND');
    const likes = removed ? await videos.bumpCounter(videoId, 'likes_count', -1, client) : video.likes_count;
    return { liked: false, likes };
  });
}

export async function share(videoId) {
  await assertVisible(videoId);
  return { shares: await videos.bumpCounter(videoId, 'shares_count', 1) };
}

// Repli mémoire de la déduplication des vues (Redis indisponible)
const recentViews = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [key, expires] of recentViews) if (expires <= now) recentViews.delete(key);
}, 60_000).unref();

/** Compte une vue au plus une fois par spectateur (utilisateur ou IP) et par fenêtre de 30 min. */
export async function recordView(videoId, { userId, ip }) {
  await assertVisible(videoId);
  const key = `view:${videoId}:${userId ? `u:${userId}` : `ip:${ip}`}`;
  let isNew = await cache.setOnce(key, VIEW_DEDUP_SECONDS);
  if (isNew === null) {
    const expires = recentViews.get(key);
    isNew = !expires || expires <= Date.now();
    if (isNew) recentViews.set(key, Date.now() + VIEW_DEDUP_SECONDS * 1000);
  }
  if (isNew) await videos.bumpCounter(videoId, 'views_count', 1);
  return { counted: isNew };
}

// --- Commentaires ----------------------------------------------------------

export async function listComments(videoId, { cursor, limit }) {
  await assertVisible(videoId);
  const rows = await videos.listComments(videoId, { cursor: decodeCursor(cursor, isTimeIdCursor), limit });
  const { items, nextCursor } = paginate(rows, limit, (last) => ({ t: last.cursor_t, id: last.id }));
  return { items: items.map(videos.toComment), nextCursor };
}

export async function addComment(userId, videoId, body) {
  const { comment, comments } = await withTransaction(async (client) => {
    await assertVisible(videoId, client);
    const id = await videos.insertComment(videoId, userId, body, client);
    const count = await videos.bumpCounter(videoId, 'comments_count', 1, client);
    return { comment: videos.toComment(await videos.findComment(id, client)), comments: count };
  });
  return { comment, comments };
}

export async function deleteComment(user, videoId, commentId) {
  return withTransaction(async (client) => {
    const comment = await videos.findComment(commentId, client);
    if (!comment || comment.video_id !== videoId) throw notFound('Commentaire introuvable', 'COMMENT_NOT_FOUND');
    const video = await videos.findRaw(videoId, client);
    // L'auteur, le créateur de la vidéo ou un admin peuvent supprimer
    if (comment.user_id !== user.id && video.creator_id !== user.id && user.role !== 'admin') {
      throw forbidden('Suppression non autorisée', 'NOT_OWNER');
    }
    await videos.deleteComment(commentId, client);
    return { comments: await videos.bumpCounter(videoId, 'comments_count', -1, client) };
  });
}

