import { query } from '../config/db.js';

// Colonnes publiques d'un utilisateur + profil (jamais le hash du mot de passe)
export const USER_PUBLIC_COLUMNS = `
  u.id, u.username, u.role, u.created_at,
  p.display_name, p.bio, p.avatar_url, p.city, p.district,
  p.followers_count, p.following_count, p.videos_count`;

export function toPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    createdAt: row.created_at,
    profile: {
      displayName: row.display_name,
      bio: row.bio,
      avatarUrl: row.avatar_url,
      city: row.city,
      district: row.district,
      followersCount: row.followers_count,
      followingCount: row.following_count,
      videosCount: row.videos_count,
    },
  };
}

/** Utilisateur complet pour la session (inclut email et téléphone). */
export function toSelfUser(row) {
  if (!row) return null;
  return { ...toPublicUser(row), email: row.email, phone: row.phone };
}

export async function findAuthByIdentifier(identifier, client) {
  const { rows } = await query(
    `SELECT u.*, ${USER_PUBLIC_COLUMNS}
       FROM users u JOIN profiles p ON p.user_id = u.id
      WHERE lower(u.email) = lower($1) OR lower(u.username) = lower($1)
      LIMIT 1`,
    [identifier],
    client,
  );
  return rows[0] ?? null;
}

export async function findSelfById(id, client) {
  const { rows } = await query(
    `SELECT u.email, u.phone, u.is_active, ${USER_PUBLIC_COLUMNS}
       FROM users u JOIN profiles p ON p.user_id = u.id
      WHERE u.id = $1`,
    [id],
    client,
  );
  return rows[0] ?? null;
}

export async function findPublicByUsernameOrId(key, viewerId) {
  const isUuid = /^[0-9a-f-]{36}$/i.test(key);
  const { rows } = await query(
    `SELECT ${USER_PUBLIC_COLUMNS},
            EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $2 AND f.followee_id = u.id) AS is_following
       FROM users u JOIN profiles p ON p.user_id = u.id
      WHERE u.is_active AND ${isUuid ? 'u.id = $1::uuid' : 'lower(u.username) = lower($1)'}`,
    [key, viewerId ?? null],
  );
  if (!rows[0]) return null;
  return { ...toPublicUser(rows[0]), isFollowing: rows[0].is_following };
}

export async function insertUser({ username, email, phone, passwordHash, role }, client) {
  const { rows } = await query(
    `INSERT INTO users (username, email, phone, password_hash, role)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [username, email.toLowerCase(), phone ?? null, passwordHash, role],
    client,
  );
  return rows[0].id;
}

export async function insertProfile({ userId, displayName, city, district }, client) {
  await query(
    `INSERT INTO profiles (user_id, display_name, city, district) VALUES ($1, $2, $3, $4)`,
    [userId, displayName, city ?? null, district ?? null],
    client,
  );
}

export async function findConflicts({ username, email, phone }) {
  const { rows } = await query(
    `SELECT lower(username) = lower($1) AS username,
            lower(email) = lower($2) AS email,
            ($3::text IS NOT NULL AND phone = $3) AS phone
       FROM users
      WHERE lower(username) = lower($1) OR lower(email) = lower($2) OR ($3::text IS NOT NULL AND phone = $3)`,
    [username, email, phone ?? null],
  );
  return {
    username: rows.some((r) => r.username),
    email: rows.some((r) => r.email),
    phone: rows.some((r) => r.phone),
  };
}

const PROFILE_FIELDS = { displayName: 'display_name', bio: 'bio', avatarUrl: 'avatar_url', city: 'city', district: 'district' };

export async function updateProfile(userId, changes) {
  const sets = [];
  const values = [userId];
  for (const [key, column] of Object.entries(PROFILE_FIELDS)) {
    if (changes[key] !== undefined) {
      values.push(changes[key]);
      sets.push(`${column} = $${values.length}`);
    }
  }
  if (sets.length) await query(`UPDATE profiles SET ${sets.join(', ')} WHERE user_id = $1`, values);
}

export async function setRole(userId, role) {
  await query('UPDATE users SET role = $2 WHERE id = $1', [userId, role]);
}

export async function isActiveUser(id, client) {
  const { rows } = await query('SELECT 1 FROM users WHERE id = $1 AND is_active', [id], client);
  return rows.length > 0;
}
