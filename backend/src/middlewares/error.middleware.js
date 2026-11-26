import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { formatZodIssues } from './validate.middleware.js';

// Codes d'erreur PostgreSQL -> réponse HTTP
const PG_ERRORS = {
  23505: [409, 'ALREADY_EXISTS', 'Cette ressource existe déjà'],
  23503: [409, 'REFERENCE_ERROR', 'Ressource liée introuvable ou encore utilisée'],
  23514: [400, 'CONSTRAINT_VIOLATION', 'Valeur refusée par une contrainte'],
  '22P02': [400, 'INVALID_INPUT', 'Format de donnée invalide'],
  22001: [400, 'VALUE_TOO_LONG', 'Valeur trop longue'],
};

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `Route introuvable : ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Erreur interne du serveur';
  let details;

  if (err instanceof AppError) {
    ({ status, code, message, details } = err);
  } else if (err instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Données invalides';
    details = formatZodIssues(err);
  } else if (err instanceof multer.MulterError) {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    code = err.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR';
    message = err.code === 'LIMIT_FILE_SIZE' ? `Fichier trop volumineux (max ${env.MAX_UPLOAD_MB} Mo)` : err.message;
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Corps JSON invalide';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Corps de requête trop volumineux';
  } else if (err?.code && PG_ERRORS[err.code]) {
    [status, code, message] = PG_ERRORS[err.code];
    if (!env.isProd) details = { constraint: err.constraint, detail: err.detail };
  }

  if (status >= 500) {
    logger.error('Erreur non gérée', { method: req.method, url: req.originalUrl, error: err?.message, stack: err?.stack });
  }

  const body = { error: { code, message } };
  if (details !== undefined) body.error.details = details;
  if (status >= 500 && !env.isProd && err?.message) body.error.debug = err.message;
  res.status(status).json(body);
}
