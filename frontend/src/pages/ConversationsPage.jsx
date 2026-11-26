import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Button, EmptyState, Spinner } from '../components/ui/index.jsx';
import { errorMessage } from '../api/client.js';
import { useChatStore } from '../stores/chatStore.js';
import { timeAgo } from '../utils/format.js';

export default function ConversationsPage() {
  const conversations = useChatStore((s) => s.conversations);
  const loaded = useChatStore((s) => s.conversationsLoaded);
  const hasMore = useChatStore((s) => Boolean(s.conversationsCursor));
  const presence = useChatStore((s) => s.presence);
  const typing = useChatStore((s) => s.typing);
  const loadConversations = useChatStore((s) => s.loadConversations);
  const [error, setError] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    loadConversations().catch((err) => setError(errorMessage(err)));
  }, [loadConversations]);

  async function more() {
    setLoadingMore(true);
    try {
      await loadConversations({ more: true });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <main className="page">
      <header className="page__header">
        <h1>Messages</h1>
      </header>

      {!loaded && !error && <div className="center"><Spinner /></div>}
      {error && !loaded && <p className="alert">{error}</p>}
      {loaded && conversations.length === 0 && (
        <EmptyState icon="chat" title="Aucune discussion" action={<Link to="/"><Button>Découvrir des offres</Button></Link>}>
          Touchez « Discuter » ou « Commander » sous une vidéo pour contacter un vendeur.
        </EmptyState>
      )}

      <div className="conv-list">
        {conversations.map((c) => {
          const isTyping = typing[c.id] === c.otherUser.id;
          return (
            <Link key={c.id} to={`/messages/${c.id}`} className={`conv-item ${c.unreadCount ? 'conv-item--unread' : ''}`}>
              <Avatar user={c.otherUser} size={52} online={Boolean(presence[c.otherUser.id]?.online)} />
              <div className="conv-item__body">
                <div className="conv-item__top">
                  <strong>{c.otherUser.displayName}</strong>
                  <span className="conv-item__time">{timeAgo(c.lastMessageAt ?? c.createdAt)}</span>
                </div>
                <div className="conv-item__preview">
                  <span className={isTyping ? 'conv-item__typing' : ''}>
                    {isTyping ? 'écrit…' : c.lastMessagePreview ?? (c.contextOffer ? `À propos de « ${c.contextOffer.title} »` : 'Nouvelle discussion')}
                  </span>
                  {c.unreadCount > 0 && <span className="unread-badge" aria-label={`${c.unreadCount} non lus`}>{c.unreadCount}</span>}
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {hasMore && (
        <Button variant="ghost" block loading={loadingMore} onClick={more} style={{ marginTop: 12 }}>Plus de discussions</Button>
      )}
    </main>
  );
}
