import { query } from '../config/db.js';

const OFFER_COLUMNS = `
  o.id, o.merchant_id, o.type, o.title, o.description, o.price_amount, o.currency, o.stock,
  o.is_active, o.category, o.city, o.district, o.image_url, o.created_at, o.updated_at,
  o.created_at::text AS cursor_t,
  u.username AS m_username, p.display_name AS m_display_name, p.avatar_url AS m_avatar_url`;

const FROM = `FROM offers o JOIN users u ON u.id = o.merchant_id JOIN profiles p ON p.user_id = o.merchant_id`;

export function toOffer(r) {
  if (!r) return null;
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    description: r.description,
    priceAmount: r.price_amount,
    currency: r.currency,
    stock: r.stock,
    isActive: r.is_active,
    category: r.category,
    city: r.city,
    district: r.district,
    imageUrl: r.image_url,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    merchant: { id: r.merchant_id, username: r.m_username, displayName: r.m_display_name, avatarUrl: r.m_avatar_url },
  };
}

export async function findById(id, client) {
  const { rows } = await query(`SELECT ${OFFER_COLUMNS} ${FROM} WHERE o.id = $1`, [id], client);
  return rows[0] ?? null;
}

/** Verrou de ligne pour la création de commande (contrôle et décrément du stock). */
export async function lockById(id, client) {
  const { rows } = await query('SELECT * FROM offers WHERE id = $1 FOR UPDATE', [id], client);
  return rows[0] ?? null;
}

export async function insert(merchantId, o, client) {
  const { rows } = await query(
    `INSERT INTO offers (merchant_id, type, title, description, price_amount, currency, stock, category, city, district, image_url, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
    [merchantId, o.type, o.title, o.description, o.priceAmount, o.currency, o.stock ?? null, o.category, o.city ?? null,
      o.district ?? null, o.imageUrl ?? null, o.isActive ?? true],
    client,
  );
  return rows[0].id;
}

const FIELDS = {
  type: 'type', title: 'title', description: 'description', priceAmount: 'price_amount', currency: 'currency',
  stock: 'stock', category: 'category', city: 'city', district: 'district', imageUrl: 'image_url', isActive: 'is_active',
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
  if (sets.length) await query(`UPDATE offers SET ${sets.join(', ')} WHERE id = $1`, values, client);
}

export async function adjustStock(id, delta, client) {
  await query('UPDATE offers SET stock = stock + $2 WHERE id = $1 AND stock IS NOT NULL', [id, delta], client);
}

/** Catalogue public ou catalogue d'un marchand, pagination (created_at, id). */
export async function list({ merchantId, category, city, type, q, includeInactive, cursor, limit }) {
  const values = [];
  const where = [];
  const add = (sql, v) => {
    values.push(v);
    where.push(sql.replaceAll('?', `$${values.length}`));
  };

  if (!includeInactive) where.push('o.is_active');
  where.push('u.is_active');
  if (merchantId) add('o.merchant_id = ?', merchantId);
  if (category) add('o.category = ?', category);
  if (type) add('o.type = ?', type);
  if (city) add('lower(o.city) = lower(?)', city);
  if (q) add('(o.title ILIKE ? OR o.description ILIKE ?)', `%${q.replace(/[%_\\]/g, '\\$&')}%`);
  if (cursor) {
    values.push(cursor.t, cursor.id);
    where.push(`(o.created_at, o.id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`);
  }
  values.push(limit + 1);

  const { rows } = await query(
    `SELECT ${OFFER_COLUMNS} ${FROM}
      WHERE ${where.join(' AND ')}
      ORDER BY o.created_at DESC, o.id DESC
      LIMIT $${values.length}`,
    values,
  );
  return rows;
}
