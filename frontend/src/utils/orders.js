// Miroir de la machine d'états du backend (services/order.service.js).
// Sert à afficher les bons boutons quand un événement order:updated arrive
// (il ne porte pas allowedTransitions, propre à chaque spectateur).
export const TRANSITIONS = {
  pending: { accepted: ['merchant'], cancelled: ['merchant', 'buyer'] },
  accepted: { in_progress: ['merchant'], cancelled: ['merchant'] },
  in_progress: { completed: ['merchant', 'buyer'], cancelled: ['merchant'] },
  completed: {},
  cancelled: {},
};

export function allowedTransitions(order, user) {
  if (!order || !user) return [];
  const buyerId = order.buyer?.id ?? order.buyerId;
  const merchantId = order.merchant?.id ?? order.merchantId;
  const role = user.id === buyerId ? 'buyer' : user.id === merchantId ? 'merchant' : user.role === 'admin' ? 'admin' : null;
  if (!role) return [];
  return Object.entries(TRANSITIONS[order.status] ?? {})
    .filter(([, roles]) => role === 'admin' || roles.includes(role))
    .map(([status]) => status);
}
