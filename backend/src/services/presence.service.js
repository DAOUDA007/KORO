import { redis, isRedisReady } from '../config/redis.js';
import { logger } from '../utils/logger.js';

// Présence : nombre de sockets ouverts par utilisateur. Redis permet de la
// partager entre instances ; la clé a un TTL rafraîchi par heartbeat, pour
// qu'un processus tué ne laisse pas un utilisateur « en ligne » pour toujours.
export const PRESENCE_TTL_SECONDS = 120;
export const HEARTBEAT_MS = 45_000;

const countKey = (id) => `presence:count:${id}`;
const lastSeenKey = (id) => `presence:last:${id}`;

// Repli mémoire (instance unique)
const memCount = new Map();
const memLastSeen = new Map();

/** Renvoie true si c'est la première connexion de l'utilisateur (il passe en ligne). */
export async function connect(userId) {
  if (isRedisReady()) {
    try {
      const [[, count]] = await redis.multi().incr(countKey(userId)).expire(countKey(userId), PRESENCE_TTL_SECONDS).exec();
      return count === 1;
    } catch (err) {
      logger.debug('presence connect: repli mémoire', { error: err.message });
    }
  }
  const count = (memCount.get(userId) ?? 0) + 1;
  memCount.set(userId, count);
  return count === 1;
}

/** Renvoie la date de dernière présence si l'utilisateur vient de passer hors ligne, sinon null. */
export async function disconnect(userId) {
  const now = new Date();
  if (isRedisReady()) {
    try {
      const count = await redis.decr(countKey(userId));
      if (count > 0) return null;
      await redis.multi().del(countKey(userId)).set(lastSeenKey(userId), now.toISOString(), 'EX', 30 * 24 * 3600).exec();
      return now;
    } catch (err) {
      logger.debug('presence disconnect: repli mémoire', { error: err.message });
    }
  }
  const count = (memCount.get(userId) ?? 1) - 1;
  if (count > 0) {
    memCount.set(userId, count);
    return null;
  }
  memCount.delete(userId);
  memLastSeen.set(userId, now);
  return now;
}

export async function heartbeat(userId) {
  if (!isRedisReady()) return;
  try {
    await redis.expire(countKey(userId), PRESENCE_TTL_SECONDS);
  } catch {
    // Prochain heartbeat
  }
}

/** { [userId]: { online: boolean, lastSeenAt: string|null } } */
export async function getPresence(userIds) {
  const ids = [...new Set(userIds)];
  const result = {};
  if (!ids.length) return result;

  if (isRedisReady()) {
    try {
      const [counts, lastSeen] = await Promise.all([
        redis.mget(ids.map(countKey)),
        redis.mget(ids.map(lastSeenKey)),
      ]);
      ids.forEach((id, i) => {
        result[id] = { online: Number(counts[i] ?? 0) > 0, lastSeenAt: lastSeen[i] ?? null };
      });
      return result;
    } catch (err) {
      logger.debug('presence get: repli mémoire', { error: err.message });
    }
  }
  for (const id of ids) {
    result[id] = { online: (memCount.get(id) ?? 0) > 0, lastSeenAt: memLastSeen.get(id)?.toISOString() ?? null };
  }
  return result;
}
