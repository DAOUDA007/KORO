import { Icon } from '../ui/index.jsx';
import OrderCard from './OrderCard.jsx';
import { formatDuration, formatPrice, formatTime } from '../../utils/format.js';

function Ticks({ status }) {
  if (status === 'pending') return <Icon name="clock" size={14} label="En attente d’envoi" />;
  if (status === 'failed') return <Icon name="alert" size={14} label="Échec de l’envoi" />;
  if (status === 'sent') return <Icon name="check" size={14} label="Envoyé" />;
  if (status === 'delivered') return <Icon name="checks" size={16} label="Distribué" />;
  return <Icon name="checks" size={16} className="is-read" label="Lu" />;
}

/**
 * Rendu d'un message selon son type. Les cartes commande ne portent des
 * boutons que sur la dernière carte de chaque commande (`latestForOrder`).
 */
export default function MessageBubble({ message, user, latestForOrder, onOpenOffer, onRetry }) {
  const mine = message.senderId === user.id;

  if (message.type === 'order' && message.order) {
    if (!latestForOrder) return <div className="system-note">{message.body} · {formatTime(message.createdAt)}</div>;
    return (
      <>
        <div className="system-note">{message.body}</div>
        <OrderCard order={message.order} conversationId={message.conversationId} user={user} interactive />
      </>
    );
  }
  if (message.type === 'system' || (message.type === 'order' && !message.order)) {
    return <div className="system-note">{message.body}</div>;
  }

  let content;
  switch (message.type) {
    case 'image':
      content = <a href={message.mediaUrl} target="_blank" rel="noreferrer"><img src={message.mediaUrl} alt="Photo" loading="lazy" /></a>;
      break;
    case 'video':
      // preload="none" : rien n'est téléchargé avant que l'utilisateur appuie sur lecture
      content = <video src={message.mediaUrl} controls preload="none" playsInline />;
      break;
    case 'audio':
      content = (
        <div style={{ display: 'grid', gap: 2 }}>
          <audio src={message.mediaUrl} controls preload="none" />
          {message.mediaDuration ? <span className="muted" style={{ fontSize: '0.75rem' }}>🎤 {formatDuration(message.mediaDuration)}</span> : null}
        </div>
      );
      break;
    case 'offer':
      content = message.offer ? (
        <button type="button" className="offer-card-msg" onClick={() => onOpenOffer(message.offer)} style={{ border: 0, background: 'none', padding: 0, textAlign: 'left' }}>
          {message.offer.imageUrl && <img src={message.offer.imageUrl} alt="" loading="lazy" />}
          <span>
            <strong style={{ display: 'block' }}>{message.offer.title}</strong>
            <span style={{ color: 'var(--accent)', fontWeight: 800 }}>{formatPrice(message.offer.priceAmount, message.offer.currency)}</span>
            <span className="muted" style={{ display: 'block', fontSize: '0.75rem' }}>Toucher pour voir / commander</span>
          </span>
        </button>
      ) : null;
      break;
    default:
      content = null;
  }

  return (
    <div className={`bubble ${mine ? 'bubble--mine' : 'bubble--theirs'} ${message.status === 'failed' ? 'bubble--failed' : ''}`}>
      {content}
      {message.body && message.type !== 'text' ? <div>{message.body}</div> : null}
      {message.type === 'text' && message.body}
      <div className="bubble__meta">
        {formatTime(message.createdAt)}
        {mine && <Ticks status={message.status} />}
      </div>
      {message.status === 'failed' && (
        <button type="button" className="bubble__retry" onClick={() => onRetry(message.clientId)}>
          Échec{message.error ? ` (${message.error})` : ''} · Réessayer
        </button>
      )}
    </div>
  );
}
