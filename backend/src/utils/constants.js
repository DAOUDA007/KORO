export const CATEGORIES = Object.freeze([
  'mode',
  'restauration',
  'beaute',
  'tech',
  'maison',
  'services',
  'evenements',
  'autre',
]);

export const OFFER_TYPES = Object.freeze(['product', 'service', 'booking']);

export const ORDER_STATUSES = Object.freeze(['pending', 'accepted', 'in_progress', 'completed', 'cancelled']);

// Durée de la fenêtre pendant laquelle une même vue n'est comptée qu'une fois
export const VIEW_DEDUP_SECONDS = 30 * 60;

// Le feed ne classe que les vidéos récentes (borne le coût SQL)
export const FEED_WINDOW_DAYS = 30;
