import { query } from '../config/db.js';
import { FEED_WINDOW_DAYS } from '../utils/constants.js';

const VIDEO_COLUMNS = `
  v.id, v.creator_id, v.caption, v.video_url, v.poster_url, v.sources, v.duration_seconds,
  v.category, v.city, v.district, v.offer_id, v.likes_count, v.comments_count, v.shares_count,
  v.views_count, v.is_published, v.created_at, v.created_at::text AS cursor_t,
  cu.username AS c_username, cp.display_name AS c_display_name, cp.avatar_url AS c_avatar_url,
  o.id AS o_id, o.type AS o_type, o.title AS o_title, o.price_amount AS o_price_amount,
  o.currency AS o_currency, o.stock AS o_stock, o.image_url AS o_image_url`;

// L'offre n'est exposée que si elle est active
const VIDEO_FROM = `
  FROM videos v
  JOIN users cu ON cu.id = v.creator_id AND cu.is_active
  JOIN profiles cp ON cp.user_id = v.creator_id
  LEFT JOIN offers o ON o.id = v.offer_id AND o.is_active`;

export function toVideo(r) {
  return {
    id: r.id,
    caption: r.caption,
    videoUrl: r.video_url,
    posterUrl: r.poster_url,
    sources: r.sources,
    durationSeconds: r.duration_seconds,
    category: r.category,
    city: r.city,
    district: r.district,
    isPublished: r.is_published,
    createdAt: r.created_at,
    stats: { likes: r.likes_count, comments: r.comments_count, shares: r.shares_count, views: r.views_count },
    creator: { id: r.creator_id, username: r.c_username, displayName: r.c_display_name, avatarUrl: r.c_avatar_url },
    offer: r.o_id
      ? {
        id: r.o_id, type: r.o_type, title: r.o_title, priceAmount: r.o_price_amount,
        currency: r.o_currency, stock: r.o_stock, imageUrl: r.o_image_url,
      }
      : null,
  };
}

// Score d'engagement récent, calculé par rapport à un instant d'ancrage fixe ($1)
// pour que deux pages successives d'un même parcours restent cohérentes.
const SCORE_SQL = `
  ((v.likes_count * 3 + v.comments_count * 4 + v.shares_count * 5 + v.views_count * 0.1)
    / power(GREATEST(extract(epoch FROM ($1::timestamptz - v.created_at)), 0) / 3600.0 + 2, 1.5))::float8`;

/**
 * Page du feed classée par (score DESC, id DESC).
 * cursor = { s: score, id } ; anchor = instant figé du parcours.
 */
export async function feedPage({ anchor, city, category, cursor, limit }) {
  const { rows } = await query(
    `SELECT ${VIDEO_COLUMNS}, s.score
       ${VIDEO_FROM}
       CROSS JOIN LATERAL (SELECT ${SCORE_SQL} AS score) s
      WHERE v.is_published
        AND v.created_at <= $1::timestamptz
        AND v.created_at > $1::timestamptz - make_interval(days => ${FEED_WINDOW_DAYS})
        AND ($2::text IS NULL OR lower(v.city) = lower($2))
        AND ($3::text IS NULL OR v.category = $3)
        AND ($4::float8 IS NULL OR (s.score, v.id) < ($4::float8, $5::uuid))
      ORDER BY s.score DESC, v.id DESC
      LIMIT $6`,
    [anchor, city ?? null, category ?? null, cursor?.s ?? null, cursor?.id ?? null, limit + 1],
  );
  return rows;
}

export async function findById(id, client) {
  const { rows } = await query(`SELECT ${VIDEO_COLUMNS} ${VIDEO_FROM} WHERE v.id = $1`, [id], client);
  return rows[0] ?? null;
}

/** Ligne brute (sans jointure), pour les contrôles de propriété. */
export async function findRaw(id, client) {
  const { rows } = await query('SELECT * FROM videos WHERE id = $1', [id], client);
  return rows[0] ?? null;
}

export async function listByCreator(creatorId, { cursor, limit, includeUnpublished }) {
  const { rows } = await query(
    `SELECT ${VIDEO_COLUMNS} ${VIDEO_FROM}
      WHERE v.creator_id = $1 AND ($2 OR v.is_published)
        AND ($3::timestamptz IS NULL OR (v.created_at, v.id) < ($3::timestamptz, $4::uuid))
      ORDER BY v.created_at DESC, v.id DESC
      LIMIT $5`,
    [creatorId, Boolean(includeUnpublished), cursor?.t ?? null, cursor?.id ?? null, limit + 1],
  );
  return rows;
}

export async function insert(creatorId, v, client) {
  const { rows } = await query(
    `INSERT INTO videos (creator_id, caption, video_url, poster_url, sources, duration_seconds, category, city, district, offer_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [creatorId, v.caption, v.videoUrl, v.posterUrl ?? null, JSON.stringify(v.sources), v.durationSeconds ?? null,
      v.category, v.city ?? null, v.district ?? null, v.offerId ?? null],
    client,
  );
  return rows[0].id;
}

const FIELDS = {
  caption: 'caption', posterUrl: 'poster_url', category: 'category', city: 'city',
  district: 'district', offerId: 'offer_id', isPublished: 'is_published',
};

export async function update(id, changes, client) {
  const sets = [];
  const values = [id];
  for (const [key, column] of Object.entries(FIELDS)) {
    if (changes[key] !== undefined) {
      values.push(changes[key]);
      sets.push(`${column} = $${values.length}`);
    }
  }
  if (sets.length) await query(`UPDATE videos SET ${sets.join(', ')} WHERE id = $1`, values, client);
}

export async function remove(id, client) {
  await query('DELETE FROM videos WHERE id = $1', [id], client);
}

export async function adjustCreatorVideoCount(creatorId, delta, client) {
  await query('UPDATE profiles SET videos_count = GREATEST(videos_count + $2, 0) WHERE user_id = $1', [creatorId, delta], client);
}

// --- Interactions ---------------------------------------------------------

/** Identifiants des vidéos likées par l'utilisateur parmi `videoIds`. */
export async function likedAmong(userId, videoIds) {
  if (!userId || !videoIds.length) return new Set();
  const { rows } = await query('SELECT video_id FROM video_likes WHERE user_id = $1 AND video_id = ANY($2::uuid[])', [userId, videoIds]);
  return new Set(rows.map((r) => r.video_id));
}

export async function followedAmong(userId, creatorIds) {
  if (!userId || !creatorIds.length) return new Set();
  const { rows } = await query('SELECT followee_id FROM follows WHERE follower_id = $1 AND followee_id = ANY($2::uuid[])', [userId, creatorIds]);
  return new Set(rows.map((r) => r.followee_id));
}

export async function insertLike(userId, videoId, client) {
  const { rowCount } = await query(
    'INSERT INTO video_likes (user_id, video_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [userId, videoId],
    client,
  );
  return rowCount === 1;
}

export async function deleteLike(userId, videoId, client) {
  const { rowCount } = await query('DELETE FROM video_likes WHERE user_id = $1 AND video_id = $2', [userId, videoId], client);
  return rowCount === 1;
}

/** Ajuste un compteur et renvoie sa nouvelle valeur. `column` est une constante interne. */
export async function bumpCounter(videoId, column, delta, client) {
  const allowed = ['likes_count', 'comments_count', 'shares_count', 'views_count'];
  if (!allowed.includes(column)) throw new Error(`Compteur inconnu : ${column}`);
  const { rows } = await query(
    `UPDATE videos SET ${column} = GREATEST(${column} + $2, 0) WHERE id = $1 RETURNING ${column} AS value`,
    [videoId, delta],
    client,
  );
  return rows[0]?.value ?? null;
}

// --- Commentaires -----------------------------------------------------------

const COMMENT_COLUMNS = `
  c.id, c.video_id, c.body, c.created_at, c.created_at::text AS cursor_t,
  u.id AS user_id, u.username, p.display_name, p.avatar_url`;

export function toComment(r) {
  return {
    id: r.id,
    videoId: r.video_id,
    body: r.body,
    createdAt: r.created_at,
    author: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
  };
}

export async function listComments(videoId, { cursor, limit }) {
  const { rows } = await query(
    `SELECT ${COMMENT_COLUMNS}
       FROM video_comments c JOIN users u ON u.id = c.user_id JOIN profiles p ON p.user_id = c.user_id
      WHERE c.video_id = $1
        AND ($2::timestamptz IS NULL OR (c.created_at, c.id) < ($2::timestamptz, $3::uuid))
      ORDER BY c.created_at DESC, c.id DESC
      LIMIT $4`,
    [videoId, cursor?.t ?? null, cursor?.id ?? null, limit + 1],
  );
  return rows;
}

export async function insertComment(videoId, userId, body, client) {
  const { rows } = await query(
    'INSERT INTO video_comments (video_id, user_id, body) VALUES ($1, $2, $3) RETURNING id',
    [videoId, userId, body],
    client,
  );
  return rows[0].id;
}

export async function findComment(id, client) {
  const { rows } = await query(
    `SELECT ${COMMENT_COLUMNS} FROM video_comments c JOIN users u ON u.id = c.user_id JOIN profiles p ON p.user_id = c.user_id WHERE c.id = $1`,
    [id],
    client,
  );
  return rows[0] ?? null;
}

export async function deleteComment(id, client) {
  await query('DELETE FROM video_comments WHERE id = $1', [id], client);
}
