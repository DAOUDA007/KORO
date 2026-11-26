import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { withTransaction } from '../config/db.js';
import * as users from '../repositories/user.repository.js';
import * as tokens from '../repositories/token.repository.js';
import { conflict, forbidden, unauthorized } from '../utils/errors.js';
import { generateRefreshToken, hashToken, refreshExpiryDate, signAccessToken } from '../utils/tokens.js';

const BCRYPT_COST = 10;
// Hash factice : la comparaison prend le même temps qu'un compte existe ou non
const DUMMY_HASH = bcrypt.hashSync('koro-timing-equalizer', BCRYPT_COST);

async function issueSession(user, { familyId = randomUUID(), userAgent, client } = {}) {
  const refreshToken = generateRefreshToken();
  const id = await tokens.insertRefreshToken(
    { userId: user.id, familyId, tokenHash: hashToken(refreshToken), userAgent, expiresAt: refreshExpiryDate() },
    client,
  );
  return { id, accessToken: signAccessToken(user), refreshToken };
}

export async function register(input, { userAgent } = {}) {
  const taken = await users.findConflicts(input);
  if (taken.username || taken.email || taken.phone) {
    const fields = Object.keys(taken).filter((k) => taken[k]);
    throw conflict('Identifiants déjà utilisés', 'ALREADY_EXISTS', { fields });
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);

  return withTransaction(async (client) => {
    const id = await users.insertUser({ ...input, passwordHash }, client);
    await users.insertProfile({ userId: id, displayName: input.displayName, city: input.city, district: input.district }, client);
    const user = users.toSelfUser(await users.findSelfById(id, client));
    const { accessToken, refreshToken } = await issueSession(user, { userAgent, client });
    return { user, accessToken, refreshToken };
  });
}

export async function login({ identifier, password }, { userAgent } = {}) {
  const row = await users.findAuthByIdentifier(identifier);
  const ok = await bcrypt.compare(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw unauthorized('Identifiant ou mot de passe incorrect', 'INVALID_CREDENTIALS');
  if (!row.is_active) throw forbidden('Ce compte est désactivé', 'ACCOUNT_DISABLED');

  const user = users.toSelfUser(row);
  const { accessToken, refreshToken } = await issueSession(user, { userAgent });
  return { user, accessToken, refreshToken };
}

/**
 * Rotation : le refresh token présenté est révoqué et remplacé. Présenter un
 * jeton déjà révoqué signale un vol probable : toute la famille est révoquée.
 */
export async function refresh(refreshToken, { userAgent } = {}) {
  const outcome = await withTransaction(async (client) => {
    const stored = await tokens.findByHashForUpdate(hashToken(refreshToken), client);
    if (!stored) return { error: unauthorized('Session invalide', 'INVALID_REFRESH_TOKEN') };

    if (stored.revoked_at) {
      await tokens.revokeFamily(stored.family_id, client);
      return { error: unauthorized('Session révoquée, reconnectez-vous', 'REFRESH_TOKEN_REUSED') };
    }
    if (stored.expires_at <= new Date()) return { error: unauthorized('Session expirée, reconnectez-vous', 'REFRESH_TOKEN_EXPIRED') };

    const row = await users.findSelfById(stored.user_id, client);
    if (!row?.is_active) {
      await tokens.revokeFamily(stored.family_id, client);
      return { error: forbidden('Ce compte est désactivé', 'ACCOUNT_DISABLED') };
    }

    const user = users.toSelfUser(row);
    const session = await issueSession(user, { familyId: stored.family_id, userAgent, client });
    await tokens.markRotated(stored.id, session.id, client);
    return { user, accessToken: session.accessToken, refreshToken: session.refreshToken };
  });

  // L'erreur est levée hors transaction : la révocation de famille est ainsi validée (COMMIT)
  if (outcome.error) throw outcome.error;
  return outcome;
}

export async function logout(refreshToken) {
  await tokens.revokeByHash(hashToken(refreshToken));
}

export async function me(userId) {
  const row = await users.findSelfById(userId);
  if (!row?.is_active) throw unauthorized('Compte introuvable ou désactivé', 'ACCOUNT_DISABLED');
  return users.toSelfUser(row);
}

/** Après un changement de rôle, un nouvel access token porte le rôle à jour. */
export function reissueAccessToken(user) {
  return signAccessToken(user);
}
