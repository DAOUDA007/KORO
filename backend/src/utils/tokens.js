import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

export function signAccessToken(user) {
  return jwt.sign({ role: user.role, username: user.username }, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: env.JWT_ACCESS_TTL,
    issuer: 'koro',
  });
}

/** Lève jwt.TokenExpiredError ou jwt.JsonWebTokenError en cas d'échec. */
export function verifyAccessToken(token) {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: 'koro' });
  return { id: payload.sub, role: payload.role, username: payload.username };
}

export function generateRefreshToken() {
  return randomBytes(48).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function refreshExpiryDate() {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export { jwt };
