import { query } from '../config/db.js';

const MESSAGE_SELECT = `
  SELECT m.id, m.seq, m.conversation_id, m.sender_id, m.client_id, m.type, m.body, m.media_url,
         m.media_duration, m.status, m.delivered_at, m.read_at, m.created_at,
         o.id AS offer_id, o.title AS offer_title, o.price_amount AS offer_price_amount,
         o.currency AS offer_currency, o.image_url AS offer_image_url, o.type AS offer_type,
         o.stock AS offer_stock, o.is_active AS offer_is_active,
         ord.id AS order_id, ord.status AS order_status, ord.quantity AS order_quantity,
         ord.total_amount AS order_total_amount, ord.currency AS order_currency,
         ord.buyer_id AS order_buyer_id, ord.merchant_id AS order_merchant_id,
         ord.offer_snapshot AS order_snapshot
    FROM messages m
    LEFT JOIN offers o ON o.id = m.offer_id
    LEFT JOIN orders ord ON ord.id = m.order_id`;

export function toMessage(r) {
  return {
    id: r.id,
    seq: r.seq,
    conversationId: r.conversation_id,
    senderId: r.sender_id,
    clientId: r.client_id,
    type: r.type,
    body: r.body,
    mediaUrl: r.media_url,
    mediaDuration: r.media_duration,
    status: r.status,
    deliveredAt: r.delivered_at,
    readAt: r.read_at,
    createdAt: r.created_at,
    offer: r.offer_id
      ? {
        id: r.offer_id, title: r.offer_title, priceAmount: r.offer_price_amount, currency: r.offer_currency,
        imageUrl: r.offer_image_url, type: r.offer_type, stock: r.offer_stock, isActive: r.offer_is_active,
      }
      : null,
    order: r.order_id
      ? {
        id: r.order_id, status: r.order_status, quantity: r.order_quantity, totalAmount: r.order_total_amount,
        currency: r.order_currency, buyerId: r.order_buyer_id, merchantId: r.order_merchant_id,
        title: r.order_snapshot?.title ?? '',
      }
      : null,
  };
}

export async function findById(id, client) {
  const { rows } = await query(`${MESSAGE_SELECT} WHERE m.id = $1`, [id], client);
  return rows[0] ?? null;
}

/**
 * Insère un message. Si (sender_id, client_id) existe déjà (renvoi après
 * coupure réseau), renvoie le message existant avec duplicate = true.
 */
export async function insert(m, client) {
  const { rows } = await query(
    `INSERT INTO messages (conversation_id, sender_id, client_id, type, body, media_url, media_duration, offer_id, order_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (sender_id, client_id) WHERE client_id IS NOT NULL DO NOTHING
     RETURNING id`,
    [m.conversationId, m.senderId ?? null, m.clientId ?? null, m.type, m.body ?? '', m.mediaUrl ?? null,
      m.mediaDuration ?? null, m.offerId ?? null, m.orderId ?? null],
    client,
  );
  if (rows[0]) return { row: await findById(rows[0].id, client), duplicate: false };

  const { rows: existing } = await query(
    `${MESSAGE_SELECT} WHERE m.sender_id = $1 AND m.client_id = $2`,
    [m.senderId, m.clientId],
    client,
  );
  return { row: existing[0], duplicate: true };
}

/** Pagination par seq : `beforeSeq` pour l'historique, `afterSeq` pour le rattrapage après reconnexion. */
export async function list(conversationId, { beforeSeq, afterSeq, limit }) {
  if (afterSeq !== undefined) {
    const { rows } = await query(
      `${MESSAGE_SELECT} WHERE m.conversation_id = $1 AND m.seq > $2 ORDER BY m.seq ASC LIMIT $3`,
      [conversationId, afterSeq, limit + 1],
    );
    return rows;
  }
  const { rows } = await query(
    `${MESSAGE_SELECT} WHERE m.conversation_id = $1 AND ($2::bigint IS NULL OR m.seq < $2)
      ORDER BY m.seq DESC LIMIT $3`,
    [conversationId, beforeSeq ?? null, limit + 1],
  );
  return rows;
}

export async function hasOfferMessage(conversationId, offerId, client) {
  const { rows } = await query(
    `SELECT 1 FROM messages WHERE conversation_id = $1 AND offer_id = $2 AND type = 'offer' LIMIT 1`,
    [conversationId, offerId],
    client,
  );
  return rows.length > 0;
}

/** sent -> delivered pour les messages reçus par `recipientId`. Renvoie les messages modifiés. */
export async function markDelivered({ recipientId, conversationId, upToSeq }) {
  const { rows } = await query(
    `UPDATE messages m SET status = 'delivered', delivered_at = now()
       FROM conversations c
      WHERE c.id = m.conversation_id AND (c.user_a = $1 OR c.user_b = $1)
        AND m.status = 'sent' AND m.sender_id IS NOT NULL AND m.sender_id <> $1
        AND ($2::uuid IS NULL OR m.conversation_id = $2)
        AND ($3::bigint IS NULL OR m.seq <= $3)
      RETURNING m.id, m.seq, m.conversation_id, m.sender_id, m.delivered_at`,
    [recipientId, conversationId ?? null, upToSeq ?? null],
  );
  return rows;
}

/** -> read pour les messages reçus par `readerId` jusqu'à `upToSeq` inclus. */
export async function markRead({ readerId, conversationId, upToSeq }, client) {
  const { rows } = await query(
    `UPDATE messages SET status = 'read', read_at = now(), delivered_at = COALESCE(delivered_at, now())
      WHERE conversation_id = $1 AND seq <= $3 AND status <> 'read'
        AND sender_id IS NOT NULL AND sender_id <> $2
      RETURNING id, seq, sender_id, read_at`,
    [conversationId, readerId, upToSeq],
    client,
  );
  return rows;
}
