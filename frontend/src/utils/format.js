// Devises sans sous-unité : le montant stocké est déjà en unités entières
const ZERO_DECIMAL = new Set(['XOF', 'XAF', 'GNF', 'JPY', 'KRW', 'RWF', 'UGX']);

/** Montant en unité mineure -> « 18 000 F CFA ». */
export function formatPrice(amount, currency = 'XOF') {
  const value = ZERO_DECIMAL.has(currency) ? amount : amount / 100;
  if (currency === 'XOF' || currency === 'XAF') {
    return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value)} F CFA`;
  }
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(value);
}

/** Conversion inverse pour les formulaires (saisie en unités principales). */
export function toMinorUnits(value, currency = 'XOF') {
  const n = Number(String(value).replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(n)) return NaN;
  return ZERO_DECIMAL.has(currency) ? Math.round(n) : Math.round(n * 100);
}

export function formatCount(n) {
  if (n == null) return '0';
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace('.0', '')} k`;
  return `${(n / 1_000_000).toFixed(1).replace('.0', '')} M`;
}

const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });

export function timeAgo(date) {
  const d = new Date(date);
  const seconds = Math.round((d.getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return 'à l’instant';
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), 'hour');
  if (abs < 7 * 86_400) return rtf.format(Math.round(seconds / 86_400), 'day');
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function formatTime(date) {
  return new Date(date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const CATEGORY_LABELS = {
  mode: 'Mode',
  restauration: 'Restauration',
  beaute: 'Beauté',
  tech: 'Tech',
  maison: 'Maison',
  services: 'Services',
  evenements: 'Événements',
  autre: 'Autre',
};

export const OFFER_TYPE_LABELS = { product: 'Produit', service: 'Service', booking: 'Réservation' };

export const ORDER_STATUS_LABELS = {
  pending: 'En attente',
  accepted: 'Acceptée',
  in_progress: 'En cours',
  completed: 'Terminée',
  cancelled: 'Annulée',
};

/** Libellé du bouton qui mène à chaque statut. */
export const ORDER_ACTION_LABELS = {
  accepted: 'Accepter',
  in_progress: 'Démarrer',
  completed: 'Terminer',
  cancelled: 'Annuler',
};
