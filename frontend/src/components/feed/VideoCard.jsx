import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Icon } from '../ui/index.jsx';
import { canAutoplay, pickSource } from '../../utils/network.js';
import { formatCount, formatPrice, timeAgo } from '../../utils/format.js';

const VIEW_AFTER_SECONDS = 2;

/**
 * Une vidéo plein écran du feed.
 * mode : 'active' (lecture), 'next' (préchargée, N+1), 'idle' (poster seul :
 * aucun élément <video>, donc aucun octet téléchargé ni mémoire de décodage).
 */
export default function VideoCard({
  video, mode, preloadNext, muted, onToggleMute, onReady, onView,
  onLike, onComments, onShare, onOrder, onFollow,
}) {
  const ref = useRef(null);
  const progressRef = useRef(null);
  const viewed = useRef(false);
  const [paused, setPaused] = useState(!canAutoplay());
  const [src] = useState(() => pickSource(video));

  // Lecture / pause selon la position dans le feed
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (mode === 'active') {
      if (canAutoplay()) {
        el.play().then(() => setPaused(false)).catch(() => setPaused(true));
      } else {
        setPaused(true);
      }
    } else {
      el.pause();
      el.currentTime = 0;
    }
  }, [mode]);

  useEffect(() => {
    if (ref.current) ref.current.muted = muted;
  }, [muted]);

  function togglePlay() {
    const el = ref.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setPaused(false)).catch(() => setPaused(true));
    } else {
      el.pause();
      setPaused(true);
    }
  }

  function onTimeUpdate(e) {
    const el = e.currentTarget;
    if (progressRef.current && el.duration) {
      progressRef.current.style.width = `${(el.currentTime / el.duration) * 100}%`;
    }
    if (!viewed.current && el.currentTime >= VIEW_AFTER_SECONDS) {
      viewed.current = true;
      onView(video.id);
    }
  }

  const { creator, offer, stats, viewer } = video;
  const preload = mode === 'active' ? 'auto' : preloadNext ? 'auto' : 'metadata';

  return (
    <article className="video-card" aria-label={`Vidéo de ${creator.displayName}`}>
      {mode === 'idle' ? (
        video.posterUrl ? <img className="video-card__media" src={video.posterUrl} alt="" loading="lazy" /> : <div className="video-card__media" />
      ) : (
        <video
          ref={ref}
          className="video-card__media"
          src={src}
          poster={video.posterUrl ?? undefined}
          preload={preload}
          muted={muted}
          playsInline
          loop
          onTimeUpdate={mode === 'active' ? onTimeUpdate : undefined}
          onCanPlayThrough={mode === 'active' ? onReady : undefined}
        />
      )}

      <button type="button" className="video-card__tap" onClick={togglePlay} aria-label={paused ? 'Lire' : 'Pause'} />
      {paused && mode === 'active' && (
        <span className="video-card__paused"><Icon name="play" size={34} /></span>
      )}
      <div className="video-card__shade" />

      <button type="button" className="icon-btn video-card__sound" onClick={onToggleMute} aria-label={muted ? 'Activer le son' : 'Couper le son'}>
        <Icon name={muted ? 'mute' : 'volume'} size={22} />
      </button>

      <div className="video-card__info">
        <Link to={`/u/${creator.username}`} className="video-card__creator">@{creator.username}</Link>
        {video.caption && <p className="video-card__caption">{video.caption}</p>}
        <div className="video-card__meta">
          {video.city && (<><Icon name="pin" size={14} />{[video.district, video.city].filter(Boolean).join(', ')} · </>)}
          {timeAgo(video.createdAt)} · {formatCount(stats.views)} vues
        </div>
        {offer && (
          <button type="button" className="offer-pill" onClick={onOrder}>
            {offer.imageUrl && <img src={offer.imageUrl} alt="" loading="lazy" />}
            <span className="offer-pill__text">
              <strong>{offer.title}</strong>
              <span>{formatPrice(offer.priceAmount, offer.currency)}</span>
            </span>
            <span className="offer-pill__cta">{offer.stock === 0 ? 'Voir' : 'Commander'}</span>
          </button>
        )}
      </div>

      <div className="video-actions">
        <div className="video-action__avatar">
          <Link to={`/u/${creator.username}`} aria-label={`Profil de ${creator.displayName}`}>
            <Avatar user={creator} size={48} />
          </Link>
          {!viewer?.followingCreator && !viewer?.isOwner && (
            <button type="button" className="video-action__follow" onClick={onFollow} aria-label={`Suivre ${creator.displayName}`} style={{ border: 0 }}>
              <Icon name="plus" size={14} />
            </button>
          )}
        </div>
        <button type="button" className={`video-action ${viewer?.liked ? 'is-liked' : ''}`} onClick={onLike} aria-pressed={Boolean(viewer?.liked)} aria-label="J’aime">
          <Icon name="heart" size={34} />
          {formatCount(stats.likes)}
        </button>
        <button type="button" className="video-action" onClick={onComments} aria-label="Commentaires">
          <Icon name="comment" size={32} />
          {formatCount(stats.comments)}
        </button>
        <button type="button" className="video-action" onClick={onShare} aria-label="Partager">
          <Icon name="share" size={32} />
          {formatCount(stats.shares)}
        </button>
        {offer && (
          <button type="button" className="video-action video-action--order" onClick={onOrder} aria-label="Voir l’offre et commander">
            <span className="video-action__bubble"><Icon name="bag" size={24} /></span>
            Offre
          </button>
        )}
      </div>

      {mode === 'active' && <div className="video-card__progress"><span ref={progressRef} style={{ width: 0 }} /></div>}
    </article>
  );
}
