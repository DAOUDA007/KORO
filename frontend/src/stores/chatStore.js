import { create } from 'zustand';
import { conversationsApi } from '../api/endpoints.js';
import { emitQuiet, emitWithAck, isSocketConnected, subscribe } from '../sockets/socketClient.js';
import { uuid } from '../utils/network.js';
import { useAuthStore } from './authStore.js';

const PREVIEWS = { image: '📷 Photo', video: '🎬 Vidéo', audio: '🎤 Message vocal', offer: '🏷️ Offre', order: '🧾 Commande' };
const previewOf = (m) => (m.type === 'text' || m.type === 'system' ? m.body : m.body ? `${PREVIEWS[m.type]} · ${m.body}` : PREVIEWS[m.type]);

const PENDING_SEQ = Number.MAX_SAFE_INTEGER;
const me = () => useAuthStore.getState().user?.id;
const outboxKey = () => `koro.outbox.${me()}`;

function loadOutbox() {
  try {
    return JSON.parse(localStorage.getItem(outboxKey()) ?? '[]');
  } catch {
    return [];
  }
}

function saveOutbox(items) {
  localStorage.setItem(outboxKey(), JSON.stringify(items));
}

function sortMessages(items) {
  return items.sort((a, b) => (a.seq ?? PENDING_SEQ) - (b.seq ?? PENDING_SEQ) || new Date(a.createdAt) - new Date(b.createdAt));
}

/** Insère ou remplace un message (même id, ou même clientId pour un envoi optimiste). */
function upsert(items, msg) {
  const idx = items.findIndex((m) => m.id === msg.id || (msg.clientId && m.clientId === msg.clientId));
  if (idx === -1) return sortMessages([...items, msg]);
  const next = [...items];
  // Ne jamais faire régresser un statut (read > delivered > sent)
  const rank = { pending: 0, failed: 0, sent: 1, delivered: 2, read: 3 };
  const prev = next[idx];
  next[idx] = { ...prev, ...msg, status: rank[prev.status] > rank[msg.status] ? prev.status : msg.status };
  return sortMessages(next);
}

const isVisible = () => document.visibilityState === 'visible';

export const useChatStore = create((set, get) => ({
  conversations: [],
  conversationsCursor: null,
  conversationsLoaded: false,
  messages: {}, // convId -> { items, hasMore, loaded }
  presence: {}, // userId -> { online, lastSeenAt }
  typing: {}, // convId -> userId | null
  unreadTotal: 0,
  activeId: null,
  flushing: false,
  flushAgain: false,

  reset() {
    set({
      conversations: [], conversationsCursor: null, conversationsLoaded: false, messages: {},
      presence: {}, typing: {}, unreadTotal: 0, activeId: null,
    });
  },

  // --- Conversations ---------------------------------------------------------

  async loadConversations({ more = false } = {}) {
    const cursor = more ? get().conversationsCursor : undefined;
    if (more && !cursor) return;
    const [page, unread] = await Promise.all([
      conversationsApi.list({ limit: 20, cursor }),
      more ? null : conversationsApi.unread(),
    ]);
    const presence = { ...get().presence };
    for (const c of page.items) presence[c.otherUser.id] = { online: c.otherUser.online, lastSeenAt: c.otherUser.lastSeenAt };
    set((s) => ({
      conversations: more ? [...s.conversations, ...page.items.filter((c) => !s.conversations.some((x) => x.id === c.id))] : page.items,
      conversationsCursor: page.nextCursor,
      conversationsLoaded: true,
      presence,
      ...(unread ? { unreadTotal: unread.total } : {}),
    }));
  },

  /** Ajoute ou met à jour une conversation (ouverte depuis une offre, etc.). */
  upsertConversation(conversation) {
    set((s) => ({
      conversations: [conversation, ...s.conversations.filter((c) => c.id !== conversation.id)],
      presence: { ...s.presence, [conversation.otherUser.id]: { online: conversation.otherUser.online, lastSeenAt: conversation.otherUser.lastSeenAt } },
    }));
  },

  async ensureConversation(id) {
    const existing = get().conversations.find((c) => c.id === id);
    if (existing) return existing;
    const { conversation } = await conversationsApi.get(id);
    get().upsertConversation(conversation);
    return conversation;
  },

  // --- Messages --------------------------------------------------------------

  async loadMessages(conversationId, { older = false } = {}) {
    const current = get().messages[conversationId];
    const firstSeq = current?.items.find((m) => m.seq && m.seq !== PENDING_SEQ)?.seq;
    const page = await conversationsApi.messages(conversationId, { limit: 30, ...(older && firstSeq ? { before: firstSeq } : {}) });
    set((s) => {
      const prev = s.messages[conversationId]?.items ?? [];
      let items = older ? prev : prev.filter((m) => m.status === 'pending' || m.status === 'failed');
      for (const m of page.items) items = upsert(items, m);
      return { messages: { ...s.messages, [conversationId]: { items, hasMore: page.hasMore, loaded: true } } };
    });
  },

  /** Rattrapage après reconnexion : messages postérieurs au dernier connu. */
  async syncMessages(conversationId) {
    const current = get().messages[conversationId];
    if (!current?.loaded) return get().loadMessages(conversationId);
    const lastSeq = [...current.items].reverse().find((m) => m.seq && m.seq !== PENDING_SEQ)?.seq ?? 0;
    const page = await conversationsApi.messages(conversationId, { after: lastSeq, limit: 100 });
    if (page.hasMore) return get().loadMessages(conversationId);
    set((s) => {
      let items = s.messages[conversationId]?.items ?? [];
      for (const m of page.items) items = upsert(items, m);
      return { messages: { ...s.messages, [conversationId]: { ...s.messages[conversationId], items } } };
    });
  },

  async openConversation(conversationId) {
    set({ activeId: conversationId });
    emitWithAck('conversation:join', { conversationId }).catch(() => {});
    await get().ensureConversation(conversationId);
    if (get().messages[conversationId]?.loaded) await get().syncMessages(conversationId);
    else await get().loadMessages(conversationId);
    get().markRead(conversationId);
  },

  closeConversation(conversationId) {
    if (get().activeId === conversationId) set({ activeId: null });
    emitQuiet('conversation:leave', { conversationId });
    emitQuiet('typing:stop', { conversationId });
  },

  markRead(conversationId) {
    const items = get().messages[conversationId]?.items ?? [];
    const lastSeq = [...items].reverse().find((m) => m.seq && m.seq !== PENDING_SEQ)?.seq;
    const conv = get().conversations.find((c) => c.id === conversationId);
    if (!lastSeq || (conv && conv.unreadCount === 0 && conv.lastReadSeq >= lastSeq)) return;

    set((s) => ({
      unreadTotal: Math.max(0, s.unreadTotal - (conv?.unreadCount ?? 0)),
      conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0, lastReadSeq: lastSeq } : c)),
    }));
    if (isSocketConnected()) emitQuiet('message:read', { conversationId, upToSeq: lastSeq });
    else conversationsApi.read(conversationId, lastSeq).catch(() => {});
  },

  // --- Envoi avec file d'attente hors ligne ----------------------------------

  send(conversationId, payload) {
    const clientId = uuid();
    const item = { clientId, conversationId, type: 'text', body: '', ...payload, createdAt: new Date().toISOString() };
    const optimistic = {
      ...item, id: `local:${clientId}`, senderId: me(), status: 'pending', seq: PENDING_SEQ, offer: null, order: null,
    };
    set((s) => ({
      messages: {
        ...s.messages,
        [conversationId]: { ...(s.messages[conversationId] ?? { hasMore: false, loaded: true }), items: upsert(s.messages[conversationId]?.items ?? [], optimistic) },
      },
    }));
    saveOutbox([...loadOutbox(), item]);
    get().flushOutbox();
  },

  retry(conversationId, clientId) {
    const msg = get().messages[conversationId]?.items.find((m) => m.clientId === clientId);
    if (!msg) return;
    get().applyMessage({ ...msg, status: 'pending' });
    const { id, senderId, status, seq, offer, order, ...item } = msg;
    saveOutbox([...loadOutbox().filter((x) => x.clientId !== clientId), item]);
    get().flushOutbox();
  },

  /** Envoie la file dans l'ordre. S'arrête au premier échec réseau (réessai à la reconnexion). */
  async flushOutbox() {
    if (!me()) return;
    if (get().flushing) {
      // Un envoi ajouté pendant le vidage sera traité juste après
      set({ flushAgain: true });
      return;
    }
    set({ flushing: true, flushAgain: false });
    let networkStop = false;
    try {
      for (const item of loadOutbox()) {
        const { conversationId, createdAt, ...payload } = item;
        let result;
        try {
          if (isSocketConnected()) {
            result = await emitWithAck('message:send', { conversationId, ...payload });
          } else {
            // Socket coupé mais HTTP peut passer (proxy) : repli REST
            const data = await conversationsApi.send(conversationId, payload);
            result = { ok: true, message: data.message };
          }
        } catch (err) {
          if (err?.response && err.response.status < 500 && err.response.status !== 429) {
            result = { ok: false, error: err.response.data?.error };
          } else {
            networkStop = true;
            break; // hors ligne / délai dépassé : on garde la file
          }
        }
        if (result?.ok) {
          get().applyMessage(result.message);
        } else if (result?.error?.code === 'RATE_LIMITED' || result?.error?.code === 'INTERNAL_ERROR') {
          networkStop = true;
          break;
        } else {
          get().applyMessage({ ...item, id: `local:${item.clientId}`, senderId: me(), status: 'failed', seq: PENDING_SEQ, error: result?.error?.message });
        }
        saveOutbox(loadOutbox().filter((x) => x.clientId !== item.clientId));
      }
    } finally {
      const again = get().flushAgain && !networkStop;
      set({ flushing: false, flushAgain: false });
      if (again) get().flushOutbox();
    }
  },

  pendingCount() {
    return loadOutbox().length;
  },

  // --- Événements temps réel -------------------------------------------------

  applyMessage(msg) {
    set((s) => {
      const bucket = s.messages[msg.conversationId];
      if (!bucket) return {};
      return { messages: { ...s.messages, [msg.conversationId]: { ...bucket, items: upsert(bucket.items, msg) } } };
    });
  },

  async onMessageNew(msg) {
    const myId = me();
    get().applyMessage(msg);
    const fromOther = (msg.actorId ?? msg.senderId) !== myId;
    const isActive = get().activeId === msg.conversationId && isVisible();

    if (!get().conversations.some((c) => c.id === msg.conversationId)) {
      try {
        await get().ensureConversation(msg.conversationId);
      } catch {
        return;
      }
    }

    set((s) => ({
      conversations: [...s.conversations]
        .map((c) => (c.id === msg.conversationId
          ? {
            ...c,
            lastMessageAt: msg.createdAt,
            lastMessagePreview: previewOf(msg),
            unreadCount: fromOther && !isActive ? c.unreadCount + 1 : c.unreadCount,
          }
          : c))
        .sort((a, b) => new Date(b.lastMessageAt ?? b.createdAt) - new Date(a.lastMessageAt ?? a.createdAt)),
      unreadTotal: fromOther && !isActive ? s.unreadTotal + 1 : s.unreadTotal,
      typing: msg.senderId && s.typing[msg.conversationId] === msg.senderId ? { ...s.typing, [msg.conversationId]: null } : s.typing,
    }));

    if (msg.senderId && msg.senderId !== myId) {
      if (isActive) get().markRead(msg.conversationId);
      else emitQuiet('message:delivered', { conversationId: msg.conversationId, upToSeq: msg.seq });
    }
  },

  onDelivered({ conversationId, messageIds }) {
    const ids = new Set(messageIds);
    set((s) => {
      const bucket = s.messages[conversationId];
      if (!bucket) return {};
      const items = bucket.items.map((m) => (ids.has(m.id) && m.status === 'sent' ? { ...m, status: 'delivered' } : m));
      return { messages: { ...s.messages, [conversationId]: { ...bucket, items } } };
    });
  },

  onRead({ conversationId, readerId, upToSeq, unreadCount }) {
    const myId = me();
    if (readerId === myId) {
      // Lu depuis un autre de mes appareils
      set((s) => {
        const conv = s.conversations.find((c) => c.id === conversationId);
        const diff = (conv?.unreadCount ?? 0) - unreadCount;
        return {
          unreadTotal: Math.max(0, s.unreadTotal - Math.max(0, diff)),
          conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, unreadCount } : c)),
        };
      });
      return;
    }
    set((s) => {
      const bucket = s.messages[conversationId];
      if (!bucket) return {};
      const items = bucket.items.map((m) => (m.senderId === myId && m.seq <= upToSeq && m.seq !== PENDING_SEQ ? { ...m, status: 'read' } : m));
      return { messages: { ...s.messages, [conversationId]: { ...bucket, items } } };
    });
  },

  /** Met à jour toutes les cartes commande qui référencent cette commande. */
  onOrderUpdated(order) {
    set((s) => {
      const bucket = s.messages[order.conversationId];
      if (!bucket) return {};
      const items = bucket.items.map((m) => (m.order?.id === order.id ? { ...m, order: { ...m.order, status: order.status } } : m));
      return { messages: { ...s.messages, [order.conversationId]: { ...bucket, items } } };
    });
  },

  setPresence(userId, state) {
    set((s) => ({ presence: { ...s.presence, [userId]: { ...s.presence[userId], ...state } } }));
  },

  setTyping(conversationId, userId) {
    set((s) => ({ typing: { ...s.typing, [conversationId]: userId } }));
  },
}));

const typingTimers = new Map();

/** Branche les événements Socket.IO sur le store. À appeler une fois connecté. */
export function wireChatSocket() {
  const store = useChatStore.getState;
  const offs = [
    subscribe('connect', () => {
      const { activeId } = store();
      store().flushOutbox();
      store().loadConversations().catch(() => {});
      if (activeId) {
        emitWithAck('conversation:join', { conversationId: activeId }).catch(() => {});
        store().syncMessages(activeId).then(() => store().markRead(activeId)).catch(() => {});
      }
    }),
    subscribe('message:new', (msg) => store().onMessageNew(msg)),
    subscribe('message:delivered', (p) => store().onDelivered(p)),
    subscribe('message:read', (p) => store().onRead(p)),
    subscribe('order:updated', (o) => store().onOrderUpdated(o)),
    subscribe('user:online', ({ userId }) => store().setPresence(userId, { online: true })),
    subscribe('user:offline', ({ userId, lastSeenAt }) => store().setPresence(userId, { online: false, lastSeenAt })),
    subscribe('typing:start', ({ conversationId, userId }) => {
      store().setTyping(conversationId, userId);
      // Sécurité : un typing:stop perdu ne laisse pas l'indicateur affiché
      clearTimeout(typingTimers.get(conversationId));
      typingTimers.set(conversationId, setTimeout(() => store().setTyping(conversationId, null), 6000));
    }),
    subscribe('typing:stop', ({ conversationId }) => store().setTyping(conversationId, null)),
  ];

  // Retour en ligne ou au premier plan : vider la file et marquer comme lu
  const onOnline = () => store().flushOutbox();
  const onVisible = () => {
    const { activeId } = store();
    if (isVisible() && activeId) store().markRead(activeId);
  };
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    offs.forEach((off) => off());
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
