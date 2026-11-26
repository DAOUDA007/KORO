import { withTransaction } from '../config/db.js';
import * as orders from '../repositories/order.repository.js';
import * as offers from '../repositories/offer.repository.js';
import * as conversations from '../repositories/conversation.repository.js';
import * as users from '../repositories/user.repository.js';
import { insertMessageTx } from './conversation.service.js';
import { emitToConversation } from '../sockets/emitter.js';
import { decodeCursor, isTimeIdCursor, paginate } from '../utils/cursor.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';

/**
 * Machine d'états : statut courant -> { statut cible: rôles autorisés }.
 * L'admin peut effectuer toute transition présente dans ce graphe.
 */
export const TRANSITIONS = Object.freeze({
  pending: { accepted: ['merchant'], cancelled: ['merchant', 'buyer'] },
  accepted: { in_progress: ['merchant'], cancelled: ['merchant'] },
  in_progress: { completed: ['merchant', 'buyer'], cancelled: ['merchant'] },
  completed: {},
  cancelled: {},
});

const STATUS_LABELS = {
  pending: 'en attente',
  accepted: 'acceptée',
  in_progress: 'en cours',
  completed: 'terminée',
  cancelled: 'annulée',
};

function roleIn(order, user) {
  if (order.buyer_id === user.id) return 'buyer';
  if (order.merchant_id === user.id) return 'merchant';
  if (user.role === 'admin') return 'admin';
  return null;
}

/** Transitions que `user` peut déclencher sur `order` (affichage des boutons). */
export function allowedTransitions(order, user) {
  const role = roleIn({ buyer_id: order.buyer?.id ?? order.buyer_id, merchant_id: order.merchant?.id ?? order.merchant_id }, user);
  const next = TRANSITIONS[order.status] ?? {};
  return Object.entries(next)
    .filter(([, roles]) => role === 'admin' || roles.includes(role))
    .map(([status]) => status);
}

async function loadOrder(id, client) {
  const row = await orders.findById(id, client);
  return row ? orders.toOrder(row, await orders.history(id, client)) : null;
}

function broadcast(order, message) {
  const participants = [order.buyer.id, order.merchant.id];
  if (message) emitToConversation(order.conversationId, participants, 'message:new', message);
  emitToConversation(order.conversationId, participants, 'order:updated', order);
}

/**
 * Commande directe, entièrement dans une transaction :
 * verrou de l'offre -> contrôle et décrément du stock -> conversation ->
 * commande + historique -> carte commande dans le fil. Diffusion après COMMIT.
 */
export async function createOrder(buyer, { offerId, quantity, note, videoId }) {
  const { order, message } = await withTransaction(async (client) => {
    const offer = await offers.lockById(offerId, client);
    if (!offer || !offer.is_active) throw notFound('Cette offre n’est plus disponible', 'OFFER_UNAVAILABLE');
    if (offer.merchant_id === buyer.id) throw badRequest('Vous ne pouvez pas commander votre propre offre', undefined, 'SELF_ORDER');
    if (!(await users.isActiveUser(offer.merchant_id, client))) throw notFound('Ce vendeur n’est plus disponible', 'MERCHANT_UNAVAILABLE');

    const tracksStock = offer.stock !== null;
    if (tracksStock && offer.stock < quantity) {
      throw conflict(
        offer.stock === 0 ? 'Rupture de stock' : `Stock insuffisant : ${offer.stock} disponible(s)`,
        'OUT_OF_STOCK',
        { available: offer.stock },
      );
    }
    if (tracksStock) await offers.adjustStock(offer.id, -quantity, client);

    const { id: conversationId } = await conversations.findOrCreateDirect(
      buyer.id, offer.merchant_id, { offerId: offer.id, videoId }, client,
    );

    const orderId = await orders.insert({
      buyerId: buyer.id,
      merchantId: offer.merchant_id,
      offerId: offer.id,
      conversationId,
      videoId,
      quantity,
      unitPriceAmount: offer.price_amount,
      currency: offer.currency,
      note,
      stockReserved: tracksStock,
      snapshot: { title: offer.title, type: offer.type, imageUrl: offer.image_url, description: offer.description },
    }, client);
    await orders.insertHistory({ orderId, fromStatus: null, toStatus: 'pending', changedBy: buyer.id, note }, client);

    const { message: card } = await insertMessageTx(client, {
      conversationId,
      actorId: buyer.id,
      senderId: null,
      type: 'order',
      orderId,
      body: `Nouvelle commande : ${offer.title} × ${quantity}`,
    });

    return { order: await loadOrder(orderId, client), message: card };
  });

  broadcast(order, message);
  return { order, message };
}

export async function changeStatus(user, orderId, { status, note }) {
  const { order, message } = await withTransaction(async (client) => {
    const current = await orders.lockById(orderId, client);
    if (!current) throw notFound('Commande introuvable', 'ORDER_NOT_FOUND');

    const role = roleIn(current, user);
    if (!role) throw forbidden('Cette commande ne vous concerne pas', 'NOT_ORDER_PARTY');

    const allowedRoles = TRANSITIONS[current.status]?.[status];
    if (!allowedRoles) {
      throw conflict(
        `Impossible de passer de « ${STATUS_LABELS[current.status]} » à « ${STATUS_LABELS[status]} »`,
        'INVALID_TRANSITION',
        { from: current.status, to: status },
      );
    }
    if (role !== 'admin' && !allowedRoles.includes(role)) {
      throw forbidden('Seul le vendeur peut effectuer cette action', 'TRANSITION_FORBIDDEN');
    }

    // Annulation : le stock réservé retourne à l'offre
    if (status === 'cancelled' && current.stock_reserved) {
      await offers.adjustStock(current.offer_id, current.quantity, client);
    }

    await orders.setStatus(orderId, status, client);
    await orders.insertHistory({ orderId, fromStatus: current.status, toStatus: status, changedBy: user.id, note }, client);

    let card = null;
    if (current.conversation_id) {
      const who = role === 'buyer' ? 'l’acheteur' : role === 'merchant' ? 'le vendeur' : 'l’équipe KORO';
      ({ message: card } = await insertMessageTx(client, {
        conversationId: current.conversation_id,
        actorId: user.id,
        senderId: null,
        type: 'order',
        orderId,
        body: `Commande ${STATUS_LABELS[status]} par ${who}${note ? ` : ${note}` : ''}`,
      }));
    }
    return { order: await loadOrder(orderId, client), message: card };
  });

  broadcast(order, message);
  return { order, message };
}

export async function getOrder(user, orderId) {
  const order = await loadOrder(orderId);
  if (!order) throw notFound('Commande introuvable', 'ORDER_NOT_FOUND');
  if (!roleIn({ buyer_id: order.buyer.id, merchant_id: order.merchant.id }, user)) {
    throw forbidden('Cette commande ne vous concerne pas', 'NOT_ORDER_PARTY');
  }
  return { ...order, allowedTransitions: allowedTransitions(order, user) };
}

export async function listOrders(user, { role, status, cursor, limit }) {
  if (role === 'all' && user.role !== 'admin') throw forbidden('Réservé aux administrateurs', 'ROLE_REQUIRED');
  const rows = await orders.list({ userId: user.id, role, status, cursor: decodeCursor(cursor, isTimeIdCursor), limit });
  const { items, nextCursor } = paginate(rows, limit, (last) => ({ t: last.cursor_t, id: last.id }));
  return {
    items: items.map((r) => {
      const order = orders.toOrder(r);
      return { ...order, allowedTransitions: allowedTransitions(order, user) };
    }),
    nextCursor,
  };
}
