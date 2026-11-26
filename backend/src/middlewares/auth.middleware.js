import { verifyAccessToken, jwt } from '../utils/tokens.js';
import { forbidden, unauthorized } from '../utils/errors.js';

function extractToken(req) {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

function decode(token) {
  try {
    return verifyAccessToken(token);
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) throw unauthorized('Session expirée', 'TOKEN_EXPIRED');
    throw unauthorized('Jeton invalide', 'INVALID_TOKEN');
  }
}

/** Exige un access token valide. Renseigne req.user = { id, role, username }. */
export function requireAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) throw unauthorized();
  req.user = decode(token);
  next();
}

/**
 * Routes publiques (feed, profils) : renseigne req.user si un jeton valide est
 * fourni. Un jeton expiré renvoie quand même 401 TOKEN_EXPIRED pour que le
 * client rafraîchisse sa session au lieu de voir silencieusement un feed anonyme.
 */
export function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  if (token) {
    try {
      req.user = verifyAccessToken(token);
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) throw unauthorized('Session expirée', 'TOKEN_EXPIRED');
      req.user = null;
    }
  }
  next();
}

/** À placer après requireAuth. L'admin passe toujours. */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (req.user.role !== 'admin' && !roles.includes(req.user.role)) {
      throw forbidden('Votre rôle ne permet pas cette action', 'ROLE_REQUIRED');
    }
    next();
  };
}
