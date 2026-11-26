import { withTransaction } from '../config/db.js';
import * as conversations from '../repositories/conversation.repository.js';
import * as messages from '../repositories/message.repository.js';
import * as offers from '../repositories/offer.repository.js';
import * as users from '../repositories/user.repository.js';
import * as presence from './presence.service.js';
import { emitToConversation, emitToUsers } from '../sockets/emitter.js';
import { decodeCursor, isTimeIdCursor, paginate } from '../utils/cursor.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';

const PREVIEWS = { image: '📷 Photo', video: '🎬 Vidéo', audio: '🎤 Message vocal', offer: '🏷️ Offre', order: '🧾 Commande' };

export function previewOf(message) {
  if (message.type === 'text' || message.type === 'system') return message.body;
  return message.body ? `${PREVIEWS[message.type]} · ${message.body}` : PREVIEWS[message.type];
}

async function assertParticipant(conversationId, userId, client) {
  const ids = await conversations.participantIds(conversationId, client);
  if (!ids) throw notFound('Conversation introuvable', 'CONVERSATION_NOT_FOUND');
  if (!ids.includes(userId)) throw forbidden('Vous ne participez pas à cette conversation', 'NOT_PARTICIPANT');
  return ids;
}

async function withPresence(items) {
  const state = await presence.getPresence(items.map((c) => c.otherUser.id));
  return items.map((c) => ({ ...c, otherUser: { ...c.otherUser, ...state[c.otherUser.id] } }));
}

/**
 * Insère un message dans une transaction existante : dédup, aperçu, non-lus.
 * Utilisé par l'envoi de message et par les cartes système des commandes.
 */
export async function insertMessageTx(client, { conversationId, actorId, ...message }) {
  const { row, duplicate } = await messages.insert({ conversationId, ...message }, client);
  const actor = actorId ?? message.senderId ?? null;
  if (!duplicate) {
    await conversations.touch(conversationId, previewOf(row), client);
    await conversations.incrementUnread(conversationId, actor, client);
  }
  // actorId (non persisté) : qui a provoqué le message, utile au client pour
  // ne pas compter comme non lue une carte système issue de sa propre action
  return { message: { ...messages.toMessage(row), actorId: actor }, duplicate };
}

/**
 * Ouvre (ou retrouve) la discussion avec un vendeur ou un utilisateur.
 * Depuis une offre, le destinataire est son marchand et une carte offre est
 * ajoutée une seule fois dans le fil.
 */
export async function openConversation(user, { recipientId, offerId, videoId }) {
  const result = await withTransaction(async (client) => {
    let otherId = recipientId;
    let offer = null;
    if (offerId) {
      offer = await offers.findById(offerId, client);
      if (!offer || !offer.is_active) throw notFound('Offre introuvable', 'OFFER_NOT_FOUND');
      otherId = offer.merchant_id;
    }
    if (!otherId) throw badRequest('recipientId ou offerId requis', undefined, 'RECIPIENT_REQUIRED');
    if (otherId === user.id) throw badRequest('Impossible de discuter avec vous-même', undefined, 'SELF_CONVERSATION');
    if (!(await users.isActiveUser(otherId, client))) throw notFound('Utilisateur introuvable', 'USER_NOT_FOUND');

    const { id, created } = await conversations.findOrCreateDirect(user.id, otherId, { offerId, videoId }, client);

    let message = null;
    if (offer && !(await messages.hasOfferMessage(id, offer.id, client))) {
      ({ message } = await insertMessageTx(client, {
        conversationId: id, senderId: user.id, type: 'offer', offerId: offer.id,
        body: `Bonjour, je suis intéressé(e) par « ${offer.title} ».`,
      }));
    }
    return { id, created, message, participants: [user.id, otherId] };
  });

  if (result.message) emitToConversation(result.id, result.participants, 'message:new', result.message);
  return { conversation: await getConversation(user.id, result.id), created: result.created };
}

export async function getConversation(userId, conversationId) {
  const row = await conversations.findForUser(conversationId, userId);
  if (!row) {
    await assertParticipant(conversationId, userId);
    throw notFound('Conversation introuvable', 'CONVERSATION_NOT_FOUND');
  }
  const [conversation] = await withPresence([conversations.toConversation(row)]);
  return conversation;
}

export async function listConversations(userId, { cursor, limit }) {
  const rows = await conversations.listForUser(userId, { cursor: decodeCursor(cursor, isTimeIdCursor), limit });
  const { items, nextCursor } = paginate(rows, limit, (last) => ({ t: last.cursor_t, id: last.id }));
  return { items: await withPresence(items.map(conversations.toConversation)), nextCursor };
}

export async function unreadTotal(userId) {
  return { total: await conversations.totalUnread(userId) };
}

/** `before` : historique (ordre chronologique renvoyé). `after` : rattrapage après reconnexion. */
export async function listMessages(userId, conversationId, { before, after, limit }) {
  await assertParticipant(conversationId, userId);
  const rows = await messages.list(conversationId, { beforeSeq: before, afterSeq: after, limit });
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const items = (after !== undefined ? page : page.reverse()).map(messages.toMessage);
  return { items, hasMore };
}

export async function sendMessage(user, conversationId, input) {
  if (input.offerId) {
    const offer = await offers.findById(input.offerId);
    if (!offer) throw badRequest('Offre introuvable', undefined, 'OFFER_NOT_FOUND');
  }
  const result = await withTransaction(async (client) => {
    const participants = await assertParticipant(conversationId, user.id, client);
    const inserted = await insertMessageTx(client, { conversationId, senderId: user.id, ...input });
    return { ...inserted, participants };
  });
  // Un renvoi dédupliqué ne rediffuse pas : l'accusé suffit à l'expéditeur
  if (!result.duplicate) emitToConversation(conversationId, result.participants, 'message:new', result.message);
  return result;
}

/** Accusé de réception d'appareil. Sans conversationId : tous les messages en attente du destinataire. */
export async function markDelivered(userId, { conversationId, upToSeq } = {}) {
  if (conversationId) await assertParticipant(conversationId, userId);
  const rows = await messages.markDelivered({ recipientId: userId, conversationId, upToSeq });
  // Regroupe par (conversation, expéditeur) : un événement par groupe
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.conversation_id}:${r.sender_id}`;
    const g = groups.get(key) ?? { conversationId: r.conversation_id, senderId: r.sender_id, messageIds: [], upToSeq: 0, deliveredAt: r.delivered_at };
    g.messageIds.push(r.id);
    g.upToSeq = Math.max(g.upToSeq, r.seq);
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    emitToUsers([g.senderId], 'message:delivered', {
      conversationId: g.conversationId, messageIds: g.messageIds, upToSeq: g.upToSeq, deliveredAt: g.deliveredAt,
    });
  }
  return { updated: rows.length };
}

export async function markRead(userId, conversationId, upToSeq) {
  const { rows, state, participants } = await withTransaction(async (client) => {
    const ids = await assertParticipant(conversationId, userId, client);
    const updated = await messages.markRead({ readerId: userId, conversationId, upToSeq }, client);
    const participant = await conversations.markRead(conversationId, userId, upToSeq, client);
    return { rows: updated, state: participant, participants: ids };
  });
  // Les deux participants : l'expéditeur voit ✓✓ bleu, les autres appareils du lecteur effacent le badge
  emitToConversation(conversationId, participants, 'message:read', {
    conversationId,
    readerId: userId,
    upToSeq,
    messageIds: rows.map((r) => r.id),
    readAt: rows[0]?.read_at ?? new Date(),
    unreadCount: state?.unread_count ?? 0,
  });
  return { updated: rows.length, unreadCount: state?.unread_count ?? 0 };
}

export { assertParticipant };
