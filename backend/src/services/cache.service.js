import { redis, isRedisReady } from '../config/redis.js';
import { logger } from '../utils/logger.js';

// Toutes les opérations sont « au mieux » : une panne Redis ne doit jamais
// faire échouer une requête, seulement la priver de cache.

export async function getJson(key) {
  if (!isRedisReady()) return null;
  try {
    const raw = await redis.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    logger.debug('cache get échoué', { key, error: err.message });
    return null;
  }
}

export async function setJson(key, value, ttlSeconds) {
  if (!isRedisReady() || ttlSeconds <= 0) return;
  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch (err) {
    logger.debug('cache set échoué', { key, error: err.message });
  }
}

export async function getNumber(key, fallback = 0) {
  if (!isRedisReady()) return fallback;
  try {
    const raw = await redis.get(key);
    return raw === null ? fallback : Number(raw);
  } catch {
    return fallback;
  }
}

export async function incr(key) {
  if (!isRedisReady()) return null;
  try {
    return await redis.incr(key);
  } catch {
    return null;
  }
}

/** SET NX EX : renvoie true si la clé vient d'être posée, null si Redis est indisponible. */
export async function setOnce(key, ttlSeconds) {
  if (!isRedisReady()) return null;
  try {
    return (await redis.set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK';
  } catch {
    return null;
  }
}
