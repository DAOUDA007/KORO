import { z } from 'zod';
import { badRequest } from '../utils/errors.js';

// Messages de validation par défaut en français
z.config(z.locales.fr());

export function formatZodIssues(error) {
  return error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}

/**
 * Valide body, query et params avec des schémas zod. Les valeurs nettoyées
 * (coercition, valeurs par défaut, champs inconnus retirés) sont placées dans
 * req.valid.{body,query,params}. En Express 5, req.query est en lecture seule,
 * d'où ce conteneur dédié.
 */
export function validate(schemas) {
  return (req, _res, next) => {
    req.valid = req.valid ?? {};
    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (!result.success) {
        throw badRequest('Données invalides', formatZodIssues(result.error), 'VALIDATION_ERROR');
      }
      req.valid[part] = result.data;
    }
    next();
  };
}
