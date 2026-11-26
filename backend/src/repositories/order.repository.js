import { query } from '../config/db.js';

const ORDER_SELECT = `
  SELECT ord.*, ord.created_at::text AS cursor_t,
         bu.username AS buyer_username, bp.display_name AS buyer_display_name, bp.avatar_url AS buyer_avatar_url,
         mu.username AS merchant_username, mp.display_name AS merchant_display_name, mp.avatar_url AS merchant_avatar_url
    FROM orders ord
    JOIN users bu ON bu.id = ord.buyer_id JOIN profiles bp ON bp.user_id = ord.buyer_id
    JOIN users mu ON mu.id = ord.merchant_id JOIN profiles mp ON mp.user_id = ord.merchant_id`;

export function toOrder(r, history) {
  const order = {
    id: r.id,
    status: r.status,
    quantity: r.quantity,
    unitPriceAmount: r.unit_price_amount,
    totalAmount: r.total_amount,
    currency: r.currency,
    note: r.note,
    offerId: r.offer_id,
    videoId: r.video_id,
    conversationId: r.conversation_id,
    offer: r.offer_snapshot,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    buyer: { id: r.buyer_id, username: r.buyer_username, displayName: r.buyer_display_name, avatarUrl: r.buyer_avatar_url },
    merchant: { id: r.merchant_id, username: r.merchant_username, displayName: r.merchant_display_name, avatarUrl: r.merchant_avatar_url },
  };
  if (history) {
    order.history = history.map((h) => ({
      fromStatus: h.from_status, toStatus: h.to_status, changedBy: h.changed_by, note: h.note, createdAt: h.created_at,
    }));
  }
  return order;
}

export async function insert(o, client) {
  const { rows } = await query(
    `INSERT INTO orders (buyer_id, merchant_id, offer_id, conversation_id, video_id, quantity, unit_price_amount,
                         total_amount, currency, offer_snapshot, note, stock_reserved)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
    [o.buyerId, o.merchantId, o.offerId, o.conversationId, o.videoId ?? null, o.quantity, o.unitPriceAmount,
      o.unitPriceAmount * o.quantity, o.currency, JSON.stringify(o.snapshot), o.note ?? '', o.stockReserved],
    client,
  );
  return rows[0].id;
}

export async function lockById(id, client) {
  const { rows } = await query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id], client);
  return rows[0] ?? null;
}

export async function findById(id, client) {
  const { rows } = await query(`${ORDER_SELECT} WHERE ord.id = $1`, [id], client);
  return rows[0] ?? null;
}

export async function setStatus(id, status, client) {
  await query('UPDATE orders SET status = $2 WHERE id = $1', [id, status], client);
}

export async function insertHistory({ orderId, fromStatus, toStatus, changedBy, note }, client) {
  await query(
    `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES ($1, $2, $3, $4, $5)`,
    [orderId, fromStatus, toStatus, changedBy, note ?? ''],
    client,
  );
}

export async function history(orderId, client) {
  const { rows } = await query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY id', [orderId], client);
  return rows;
}

/** role = 'buyer' (commandes passées) | 'merchant' (commandes reçues) | 'all' (admin). */
export async function list({ userId, role, status, cursor, limit }) {
  const column = role === 'merchant' ? 'ord.merchant_id' : 'ord.buyer_id';
  const { rows } = await query(
    `${ORDER_SELECT}
      WHERE ($1::uuid IS NULL OR ${column} = $1)
        AND ($2::text IS NULL OR ord.status = $2)
        AND ($3::timestamptz IS NULL OR (ord.created_at, ord.id) < ($3::timestamptz, $4::uuid))
      ORDER BY ord.created_at DESC, ord.id DESC
      LIMIT $5`,
    [role === 'all' ? null : userId, status ?? null, cursor?.t ?? null, cursor?.id ?? null, limit + 1],
  );
  return rows;
}
