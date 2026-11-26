import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, StatusBadge } from '../ui/index.jsx';
import { ordersApi } from '../../api/endpoints.js';
import { errorMessage } from '../../api/client.js';
import { toast } from '../../stores/uiStore.js';
import { allowedTransitions } from '../../utils/orders.js';
import { ORDER_ACTION_LABELS, ORDER_STATUS_LABELS, formatPrice, timeAgo } from '../../utils/format.js';

const VARIANT = { accepted: 'primary', in_progress: 'primary', completed: 'success', cancelled: 'danger' };

/** Ligne de suivi de commande (tableau de bord du profil). */
export default function OrderRow({ order, user, onChange }) {
  const [busy, setBusy] = useState(null);
  const isBuyer = order.buyer.id === user.id;
  const counterpart = isBuyer ? order.merchant : order.buyer;
  const actions = allowedTransitions(order, user);

  async function run(status) {
    if (status === 'cancelled' && !window.confirm('Annuler cette commande ?')) return;
    setBusy(status);
    try {
      const { order: updated } = await ordersApi.changeStatus(order.id, status);
      onChange(updated);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="order-row">
      <div className="order-row__head">
        <strong>{order.offer?.title}</strong>
        <StatusBadge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
      </div>
      <div className="order-row__meta">
        {isBuyer ? 'Vendeur' : 'Client'} : {counterpart.displayName} · × {order.quantity} ·{' '}
        <strong style={{ color: 'var(--text)' }}>{formatPrice(order.totalAmount, order.currency)}</strong> · {timeAgo(order.createdAt)}
      </div>
      {order.note && <div className="order-row__meta">« {order.note} »</div>}
      <div className="order-row__actions">
        {actions.map((status) => (
          <Button key={status} size="sm" variant={VARIANT[status]} loading={busy === status} disabled={Boolean(busy)} onClick={() => run(status)}>
            {status === 'completed' && isBuyer ? 'Confirmer la réception' : ORDER_ACTION_LABELS[status]}
          </Button>
        ))}
        {order.conversationId && (
          <Link to={`/messages/${order.conversationId}`} className="btn btn--secondary btn--sm">Discussion</Link>
        )}
      </div>
    </div>
  );
}
