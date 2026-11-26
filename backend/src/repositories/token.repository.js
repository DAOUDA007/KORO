import { query } from '../config/db.js';

export async function insertRefreshToken({ userId, familyId, tokenHash, userAgent, expiresAt }, client) {
  const { rows } = await query(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [userId, familyId, tokenHash, userAgent?.slice(0, 300) ?? null, expiresAt],
    client,
  );
  return rows[0].id;
}

/** Verrouille la ligne pour la durée de la transaction (rotation sans course). */
export async function findByHashForUpdate(tokenHash, client) {
  const { rows } = await query('SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE', [tokenHash], client);
  return rows[0] ?? null;
}

export async function markRotated(id, replacedBy, client) {
  await query('UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $2 WHERE id = $1', [id, replacedBy], client);
}

export async function revokeFamily(familyId, client) {
  await query('UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [familyId], client);
}

export async function revokeByHash(tokenHash) {
  const { rows } = await query(
    `UPDATE refresh_tokens SET revoked_at = now()
      WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1) AND revoked_at IS NULL
      RETURNING id`,
    [tokenHash],
  );
  return rows.length;
}

export async function deleteExpired() {
  await query(`DELETE FROM refresh_tokens WHERE expires_at < now() - interval '7 days'`);
}
