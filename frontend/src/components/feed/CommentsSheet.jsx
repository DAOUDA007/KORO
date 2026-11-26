import { useState } from 'react';
import { Avatar, BottomSheet, Button, EmptyState, Spinner } from '../ui/index.jsx';
import { videosApi } from '../../api/endpoints.js';
import { errorMessage } from '../../api/client.js';
import { useAuthGate, useCursorList } from '../../hooks/index.js';
import { toast } from '../../stores/uiStore.js';
import { timeAgo } from '../../utils/format.js';

export default function CommentsSheet({ videoId, open, onClose, onCountChange }) {
  const requireAuth = useAuthGate();
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const list = useCursorList(
    (cursor) => (open && videoId ? videosApi.comments(videoId, { cursor, limit: 20 }) : Promise.resolve({ items: [], nextCursor: null })),
    [videoId, open],
  );

  async function submit() {
    const text = body.trim();
    if (!text) return;
    setSending(true);
    try {
      const { comment, comments } = await videosApi.addComment(videoId, text);
      list.setItems((items) => [comment, ...items]);
      onCountChange?.(comments);
      setBody('');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSending(false);
    }
  }

  const footer = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        requireAuth(submit);
      }}
      style={{ display: 'flex', gap: 8 }}
    >
      <input
        className="input"
        placeholder="Ajouter un commentaire…"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={1000}
        aria-label="Votre commentaire"
      />
      <Button type="submit" loading={sending} disabled={!body.trim()}>Envoyer</Button>
    </form>
  );

  return (
    <BottomSheet open={open} onClose={onClose} title="Commentaires" footer={footer}>
      {list.items.length === 0 && list.loading && <div className="center" style={{ minHeight: 120 }}><Spinner /></div>}
      {list.items.length === 0 && !list.loading && <EmptyState icon="comment" title="Aucun commentaire">Soyez le premier à réagir.</EmptyState>}
      <div style={{ display: 'grid', gap: 14 }}>
        {list.items.map((c) => (
          <div key={c.id} style={{ display: 'flex', gap: 10 }}>
            <Avatar user={c.author} size={34} />
            <div>
              <div style={{ fontSize: '0.8rem' }} className="muted">
                <strong style={{ color: 'var(--text)' }}>{c.author.displayName}</strong> · {timeAgo(c.createdAt)}
              </div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{c.body}</div>
            </div>
          </div>
        ))}
      </div>
      {!list.done && list.items.length > 0 && (
        <Button variant="ghost" block loading={list.loading} onClick={list.loadMore}>Voir plus</Button>
      )}
    </BottomSheet>
  );
}
