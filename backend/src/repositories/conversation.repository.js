import { query } from '../config/db.js';

/**
 * Trouve ou crée la conversation directe entre deux utilisateurs. Le contexte
 * (offre, vidéo) est mis à jour s'il est fourni. Sûr en concurrence grâce à
 * ON CONFLICT sur (user_a, user_b).
 */
export async function findOrCreateDirect(userX, userY, { offerId = null, videoId = null } = {}, client) {
  const [a, b] = [userX, userY].sort();
  const { rows } = await query(
    `INSERT INTO conversations (user_a, user_b, context_offer_id, context_video_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_a, user_b) DO UPDATE
       SET context_offer_id = COALESCE(EXCLUDED.context_offer_id, conversations.context_offer_id),
           context_video_id = COALESCE(EXCLUDED.context_video_id, conversations.context_video_id)
     RETURNING id, (xmax = 0) AS created`,
    [a, b, offerId, videoId],
    client,
  );
  const { id, created } = rows[0];
  await query(
    `INSERT INTO conversation_participants (conversation_id, user_id) VALUES ($1, $2), ($1, $3)
     ON CONFLICT DO NOTHING`,
    [id, a, b],
    client,
  );
  return { id, created };
}

export async function participantIds(conversationId, client) {
  const { rows } = await query('SELECT user_a, user_b FROM conversations WHERE id = $1', [conversationId], client);
  return rows[0] ? [rows[0].user_a, rows[0].user_b] : null;
}

export async function isParticipant(conversationId, userId, client) {
  const { rows } = await query(
    'SELECT 1 FROM conversations WHERE id = $1 AND (user_a = $2 OR user_b = $2)',
    [conversationId, userId],
    client,
  );
  return rows.length > 0;
}

const LIST_SQL = `
  SELECT c.id, c.created_at, c.last_message_at, c.last_message_preview,
         COALESCE(c.last_message_at, c.created_at) AS sort_at,
         COALESCE(c.last_message_at, c.created_at)::text AS cursor_t,
         me.unread_count, me.last_read_seq,
         other.id AS other_id, other.username AS other_username,
         op.display_name AS other_display_name, op.avatar_url AS other_avatar_url,
         o.id AS offer_id, o.title AS offer_title, o.price_amount AS offer_price_amount,
         o.currency AS offer_currency, o.image_url AS offer_image_url,
         c.context_video_id
    FROM conversations c
    JOIN conversation_participants me ON me.conversation_id = c.id AND me.user_id = $1
    JOIN users other ON other.id = CASE WHEN c.user_a = $1 THEN c.user_b ELSE c.user_a END
    JOIN profiles op ON op.user_id = other.id
    LEFT JOIN offers o ON o.id = c.context_offer_id`;

export function toConversation(r) {
  return {
    id: r.id,
    createdAt: r.created_at,
    lastMessageAt: r.last_message_at,
    lastMessagePreview: r.last_message_preview,
    unreadCount: r.unread_count,
    lastReadSeq: r.last_read_seq,
    otherUser: { id: r.other_id, username: r.other_username, displayName: r.other_display_name, avatarUrl: r.other_avatar_url },
    contextOffer: r.offer_id
      ? { id: r.offer_id, title: r.offer_title, priceAmount: r.offer_price_amount, currency: r.offer_currency, imageUrl: r.offer_image_url }
      : null,
    contextVideoId: r.context_video_id,
  };
}

export async function listForUser(userId, { cursor, limit }) {
  const { rows } = await query(
    `${LIST_SQL}
      WHERE ($2::timestamptz IS NULL OR (COALESCE(c.last_message_at, c.created_at), c.id) < ($2::timestamptz, $3::uuid))
      ORDER BY sort_at DESC, c.id DESC
      LIMIT $4`,
    [userId, cursor?.t ?? null, cursor?.id ?? null, limit + 1],
  );
  return rows;
}

export async function findForUser(conversationId, userId, client) {
  const { rows } = await query(`${LIST_SQL} WHERE c.id = $2`, [userId, conversationId], client);
  return rows[0] ?? null;
}

export async function touch(conversationId, preview, client) {
  await query(
    'UPDATE conversations SET last_message_at = now(), last_message_preview = $2 WHERE id = $1',
    [conversationId, preview.slice(0, 140)],
    client,
  );
}

/** +1 non-lu pour tous les participants sauf `exceptUserId` (null : tous). */
export async function incrementUnread(conversationId, exceptUserId, client) {
  await query(
    `UPDATE conversation_participants SET unread_count = unread_count + 1
      WHERE conversation_id = $1 AND ($2::uuid IS NULL OR user_id <> $2)`,
    [conversationId, exceptUserId ?? null],
    client,
  );
}

/** Recalcule les non-lus après lecture jusqu'à `upToSeq`. */
export async function markRead(conversationId, userId, upToSeq, client) {
  const { rows } = await query(
    `UPDATE conversation_participants cp
        SET last_read_seq = GREATEST(cp.last_read_seq, $3),
            unread_count = (
              SELECT count(*) FROM messages m
               WHERE m.conversation_id = $1 AND m.seq > GREATEST(cp.last_read_seq, $3)
                 AND m.sender_id IS DISTINCT FROM $2)
      WHERE cp.conversation_id = $1 AND cp.user_id = $2
      RETURNING cp.unread_count, cp.last_read_seq`,
    [conversationId, userId, upToSeq],
    client,
  );
  return rows[0] ?? null;
}

export async function totalUnread(userId) {
  const { rows } = await query(
    'SELECT COALESCE(sum(unread_count), 0)::int AS total FROM conversation_participants WHERE user_id = $1',
    [userId],
  );
  return rows[0].total;
}
