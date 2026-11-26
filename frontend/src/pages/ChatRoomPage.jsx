import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import MessageBubble from '../components/chat/MessageBubble.jsx';
import Composer from '../components/chat/Composer.jsx';
import OfferBottomSheet from '../components/offers/OfferBottomSheet.jsx';
import { Avatar, EmptyState, Icon, Spinner } from '../components/ui/index.jsx';
import { errorMessage } from '../api/client.js';
import { useAuthStore } from '../stores/authStore.js';
import { useChatStore } from '../stores/chatStore.js';
import { formatPrice, timeAgo } from '../utils/format.js';

const NEAR_BOTTOM_PX = 120;

function dayLabel(date) {
  const d = new Date(date);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Aujourd’hui';
  if (d.toDateString() === yesterday.toDateString()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function ChatRoomPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const conv = useChatStore((s) => s.conversations.find((c) => c.id === id));
  const bucket = useChatStore((s) => s.messages[id]);
  const typingUser = useChatStore((s) => s.typing[id]);
  const presence = useChatStore((s) => (conv ? s.presence[conv.otherUser.id] : null));
  const { openConversation, closeConversation, loadMessages, send, retry } = useChatStore.getState();

  const [error, setError] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [offerId, setOfferId] = useState(null);
  const listRef = useRef(null);
  const stick = useRef(true);
  const prevHeight = useRef(null);

  useEffect(() => {
    setError(null);
    stick.current = true;
    openConversation(id).catch((err) => setError(errorMessage(err, 'Discussion introuvable')));
    return () => closeConversation(id);
  }, [id, openConversation, closeConversation]);

  const items = bucket?.items ?? [];

  // Seule la dernière carte d'une commande affiche les boutons d'action
  const latestOrderCard = useMemo(() => {
    const map = new Map();
    for (const m of items) if (m.type === 'order' && m.order) map.set(m.order.id, m.id);
    return map;
  }, [items]);

  // Défilement : coller en bas si l'utilisateur y était ; préserver la position en chargeant l'historique
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (prevHeight.current !== null) {
      el.scrollTop = el.scrollHeight - prevHeight.current;
      prevHeight.current = null;
    } else if (stick.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [items.length, typingUser]);

  async function onScroll(e) {
    const el = e.currentTarget;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    if (el.scrollTop < 80 && bucket?.hasMore && !loadingOlder) {
      setLoadingOlder(true);
      prevHeight.current = el.scrollHeight;
      try {
        await loadMessages(id, { older: true });
      } catch {
        prevHeight.current = null;
      } finally {
        setLoadingOlder(false);
      }
    }
  }

  function onSend(payload) {
    stick.current = true;
    send(id, payload);
  }

  if (error) {
    return (
      <main className="page">
        <EmptyState icon="alert" title="Discussion indisponible" action={<Link to="/messages">Retour aux messages</Link>}>{error}</EmptyState>
      </main>
    );
  }

  const other = conv?.otherUser;
  let statusLine = '';
  if (typingUser && typingUser === other?.id) statusLine = 'écrit…';
  else if (presence?.online) statusLine = 'en ligne';
  else if (presence?.lastSeenAt) statusLine = `vu ${timeAgo(presence.lastSeenAt)}`;

  let lastDay = null;

  return (
    <main className="chat">
      <header className="topbar">
        <button type="button" className="icon-btn" onClick={() => navigate('/messages')} aria-label="Retour">
          <Icon name="back" />
        </button>
        {other && (
          <Link to={`/u/${other.username}`} style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, color: 'inherit' }}>
            <Avatar user={other} size={40} online={Boolean(presence?.online)} />
            <span className="topbar__title">
              <strong>{other.displayName}</strong>
              <small style={statusLine === 'écrit…' || statusLine === 'en ligne' ? { color: 'var(--success)' } : undefined}>{statusLine || `@${other.username}`}</small>
            </span>
          </Link>
        )}
      </header>

      {conv?.contextOffer && (
        <button type="button" className="chat__context" onClick={() => setOfferId(conv.contextOffer.id)}>
          {conv.contextOffer.imageUrl && <img src={conv.contextOffer.imageUrl} alt="" />}
          <span style={{ flex: 1, textAlign: 'left' }}>
            <strong style={{ display: 'block' }}>{conv.contextOffer.title}</strong>
            <span className="muted">{formatPrice(conv.contextOffer.priceAmount, conv.contextOffer.currency)}</span>
          </span>
          <span className="btn btn--primary btn--sm">Commander</span>
        </button>
      )}

      <div className="chat__messages" ref={listRef} onScroll={onScroll} aria-live="polite">
        {!bucket?.loaded && <div className="center"><Spinner /></div>}
        {loadingOlder && <div style={{ alignSelf: 'center' }}><Spinner size={20} /></div>}
        {items.map((m) => {
          const day = new Date(m.createdAt).toDateString();
          const showDay = day !== lastDay;
          lastDay = day;
          return (
            <Fragment key={m.id}>
              {showDay && <div className="chat__day">{dayLabel(m.createdAt)}</div>}
              <MessageBubble
                message={m}
                user={user}
                latestForOrder={latestOrderCard.get(m.order?.id) === m.id}
                onOpenOffer={(offer) => setOfferId(offer.id)}
                onRetry={(clientId) => retry(id, clientId)}
              />
            </Fragment>
          );
        })}
      </div>

      {typingUser && typingUser === other?.id && <div className="typing">{other.displayName} écrit…</div>}
      <Composer conversationId={id} onSend={onSend} />

      <OfferBottomSheet open={Boolean(offerId)} offerId={offerId} videoId={conv?.contextVideoId ?? undefined} onClose={() => setOfferId(null)} />
    </main>
  );
}
