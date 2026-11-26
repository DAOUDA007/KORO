import { badRequest } from './errors.js';

/** Curseur opaque : JSON encodé en base64url. */
export function encodeCursor(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/**
 * Décode un curseur et vérifie sa forme avec `check(value)`.
 * Un curseur absent renvoie null ; un curseur illisible lève 400 INVALID_CURSOR.
 */
export function decodeCursor(cursor, check = () => true) {
  if (!cursor) return null;
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!check(value)) throw new Error('shape');
    return value;
  } catch {
    throw badRequest('Curseur de pagination invalide', undefined, 'INVALID_CURSOR');
  }
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PG_TS_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?([+-]\d{2}(:?\d{2})?|Z)?$/;

/** Curseur { t: horodatage PostgreSQL en texte (microsecondes), id: uuid }. */
export function isTimeIdCursor(v) {
  return typeof v?.t === 'string' && PG_TS_RE.test(v.t) && UUID_RE.test(v.id ?? '');
}

/**
 * Découpe un résultat demandé avec `limit + 1` lignes : renvoie la page et le
 * curseur suivant (null s'il n'y a plus rien).
 */
export function paginate(rows, limit, toCursor) {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items, nextCursor: hasMore ? encodeCursor(toCursor(items[items.length - 1])) : null };
}
