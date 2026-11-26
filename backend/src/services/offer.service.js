import { withTransaction } from '../config/db.js';
import * as offers from '../repositories/offer.repository.js';
import * as videos from '../repositories/video.repository.js';
import { decodeCursor, isTimeIdCursor, paginate } from '../utils/cursor.js';
import { forbidden, notFound } from '../utils/errors.js';
import { invalidateFeed } from './video.service.js';

const canManage = (offerRow, user) => user && (offerRow.merchant_id === user.id || user.role === 'admin');

export async function getOffer(id, viewer) {
  const row = await offers.findById(id);
  // Une offre désactivée n'est visible que de son marchand (et des admins)
  if (!row || (!row.is_active && !canManage(row, viewer))) throw notFound('Offre introuvable', 'OFFER_NOT_FOUND');
  return offers.toOffer(row);
}

export async function listOffers(filters, viewer) {
  const includeInactive = Boolean(filters.merchantId && viewer && (viewer.id === filters.merchantId || viewer.role === 'admin') && filters.includeInactive);
  const rows = await offers.list({ ...filters, includeInactive, cursor: decodeCursor(filters.cursor, isTimeIdCursor) });
  const { items, nextCursor } = paginate(rows, filters.limit, (last) => ({ t: last.cursor_t, id: last.id }));
  return { items: items.map(offers.toOffer), nextCursor };
}

/** Crée une offre et, si `videoId` est fourni, l'épingle sur cette vidéo du marchand. */
export async function createOffer(user, { videoId, ...input }) {
  const id = await withTransaction(async (client) => {
    const offerId = await offers.insert(user.id, input, client);
    if (videoId) {
      const video = await videos.findRaw(videoId, client);
      if (!video) throw notFound('Vidéo introuvable', 'VIDEO_NOT_FOUND');
      if (video.creator_id !== user.id && user.role !== 'admin') throw forbidden('Cette vidéo ne vous appartient pas', 'NOT_OWNER');
      await videos.update(videoId, { offerId }, client);
    }
    return offerId;
  });
  if (videoId) await invalidateFeed();
  return getOffer(id, user);
}

export async function updateOffer(user, id, changes) {
  await withTransaction(async (client) => {
    const row = await offers.lockById(id, client);
    if (!row) throw notFound('Offre introuvable', 'OFFER_NOT_FOUND');
    if (!canManage(row, user)) throw forbidden('Cette offre ne vous appartient pas', 'NOT_OWNER');
    await offers.update(id, changes, client);
  });
  // Le titre, le prix ou l'activation apparaissent dans le feed
  await invalidateFeed();
  return getOffer(id, user);
}

export function setActive(user, id, isActive) {
  return updateOffer(user, id, { isActive });
}
