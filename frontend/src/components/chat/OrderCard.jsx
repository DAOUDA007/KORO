import { useState } from 'react';
import { Button, StatusBadge } from '../ui/index.jsx';
import { ordersApi } from '../../api/endpoints.js';
import { errorMessage } from '../../api/client.js';
import { useChatStore } from '../../stores/chatStore.js';
import { toast } from '../../stores/uiStore.js';
import { allowedTransitions } from '../../utils/orders.js';
import { ORDER_ACTION_LABELS, ORDER_STATUS_LABELS, formatPrice } from '../../utils/format.js';

const VARIANT = { accepted: 'primary', in_progress: 'primary', completed: 'success', cancelled: 'danger' };

/**
 * Carte commande dans le fil : statut en direct et boutons d'action selon le
 * rôle (vendeur : accepter / démarrer / terminer ; acheteur : annuler tant que
 * « en attente », confirmer la réception quand « en cours »).
 */
export default function OrderCard({ order, conversationId, user, interactive }) {
  const [busy, setBusy] = useState(null);
  const onOrderUpdated = useChatStore((s) => s.onOrderUpdated);
  const actions = interactive ? allowedTransitions(order, user) : [];
  const isBuyer = user?.id === order.buyerId;

  async function run(status) {
    if (status === 'cancelled' && !window.confirm('Annuler cette commande ?')) return;
    setBusy(status);
    try {
      const { order: updated } = await ordersApi.changeStatus(order.id, status);
      // L'événement temps réel arrivera aussi ; on applique tout de suite
      onOrderUpdated({ ...updated, conversationId });
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  const label = (status) => (status === 'completed' && isBuyer ? 'Confirmer la réception' : ORDER_ACTION_LABELS[status]);

  return (
    <div className="system-card" role="group" aria-label={`Commande ${order.title}`}>
      <div className="system-card__head">
        <span className="system-card__title">🧾 {order.title}</span>
        <StatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
      </div>
      <div className="system-card__line">
        Quantité {order.quantity} · Total <strong style={{ color: 'var(--text)' }}>{formatPrice(order.totalAmount, order.currency)}</strong>
      </div>
      {actions.length > 0 && (
        <div className="system-card__actions">
          {actions.map((status) => (
            <Button key={status} size="sm" variant={VARIANT[status]} loading={busy === status} disabled={Boolean(busy)} onClick={() => run(status)}>
              {label(status)}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
