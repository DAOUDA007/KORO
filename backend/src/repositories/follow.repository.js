import { query } from '../config/db.js';
import { USER_PUBLIC_COLUMNS, toPublicUser } from './user.repository.js';

/** Renvoie true si l'abonnement vient d'être créé (false s'il existait déjà). */
export async function insertFollow(followerId, followeeId, client) {
  const { rowCount } = await query(
    'INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [followerId, followeeId],
    client,
  );
  return rowCount === 1;
}

export async function deleteFollow(followerId, followeeId, client) {
  const { rowCount } = await query('DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2', [followerId, followeeId], client);
  return rowCount === 1;
}

export async function adjustFollowCounters(followerId, followeeId, delta, client) {
  await query('UPDATE profiles SET following_count = GREATEST(following_count + $2, 0) WHERE user_id = $1', [followerId, delta], client);
  await query('UPDATE profiles SET followers_count = GREATEST(followers_count + $2, 0) WHERE user_id = $1', [followeeId, delta], client);
}

export async function listFollowers(userId, { limit, cursor }) {
  const { rows } = await query(
    `SELECT ${USER_PUBLIC_COLUMNS}, f.created_at AS followed_at, f.created_at::text AS cursor_t
       FROM follows f
       JOIN users u ON u.id = f.follower_id
       JOIN profiles p ON p.user_id = u.id
      WHERE f.followee_id = $1
        AND ($2::timestamptz IS NULL OR (f.created_at, f.follower_id) < ($2::timestamptz, $3::uuid))
      ORDER BY f.created_at DESC, f.follower_id DESC
      LIMIT $4`,
    [userId, cursor?.t ?? null, cursor?.id ?? null, limit + 1],
  );
  return rows.map((r) => ({ ...toPublicUser(r), followedAt: r.followed_at, cursorT: r.cursor_t }));
}

/** Identifiants des personnes avec qui l'utilisateur partage une conversation (pour la présence). */
export async function listContactIds(userId) {
  const { rows } = await query(
    `SELECT CASE WHEN user_a = $1 THEN user_b ELSE user_a END AS id
       FROM conversations WHERE user_a = $1 OR user_b = $1`,
    [userId],
  );
  return rows.map((r) => r.id);
}
