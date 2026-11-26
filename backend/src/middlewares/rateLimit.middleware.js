import { redis, isRedisReady } from '../config/redis.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

// Repli mémoire (un seul processus) : Map clé -> { count, resetAt }
const memory = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of memory) if (entry.resetAt <= now) memory.delete(key);
}, 60_000).unref();

async function hit(key, windowSeconds) {
  if (isRedisReady()) {
    try {
      // SET NX pose la fenêtre une seule fois ; INCR compte (compatible Redis < 7)
      const results = await redis.multi().set(key, 0, 'EX', windowSeconds, 'NX').incr(key).pttl(key).exec();
      const count = results[1][1];
      const ttl = results[2][1];
      return { count, resetAt: Date.now() + (ttl > 0 ? ttl : windowSeconds * 1000) };
    } catch {
      // Redis vient de tomber : on continue en mémoire
    }
  }
  const now = Date.now();
  let entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowSeconds * 1000 };
    memory.set(key, entry);
  }
  entry.count += 1;
  return entry;
}

/**
 * Limitation à fenêtre fixe par IP (ou par utilisateur si connecté).
 * Partagée entre instances via Redis, en mémoire sinon.
 */
export function rateLimit({
  name = 'global',
  windowSeconds = env.RATE_LIMIT_WINDOW_SECONDS,
  max = env.RATE_LIMIT_MAX,
  byUser = false,
} = {}) {
  return async (req, res, next) => {
    const who = byUser && req.user ? `u:${req.user.id}` : `ip:${req.ip}`;
    const { count, resetAt } = await hit(`rl:${name}:${who}`, windowSeconds);
    const remaining = Math.max(0, max - count);
    const resetSeconds = Math.max(0, Math.ceil((resetAt - Date.now()) / 1000));

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (count > max) {
      res.setHeader('Retry-After', String(resetSeconds));
      throw new AppError(429, 'RATE_LIMITED', 'Trop de requêtes, réessayez dans quelques instants');
    }
    next();
  };
}

export const authRateLimit = rateLimit({ name: 'auth', max: env.AUTH_RATE_LIMIT_MAX });

/** Test uniquement : vide le compteur mémoire. */
export function resetMemoryRateLimits() {
  memory.clear();
}
