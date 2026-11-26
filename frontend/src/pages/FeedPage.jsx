import { useCallback, useEffect, useRef, useState } from 'react';
import VideoCard from '../components/feed/VideoCard.jsx';
import CommentsSheet from '../components/feed/CommentsSheet.jsx';
import OfferBottomSheet from '../components/offers/OfferBottomSheet.jsx';
import { useVideoActions } from '../components/feed/useVideoActions.js';
import { Button, Chip, EmptyState, Spinner } from '../components/ui/index.jsx';
import { videosApi } from '../api/endpoints.js';
import { errorMessage } from '../api/client.js';
import { useAuthStore } from '../stores/authStore.js';
import { CATEGORY_LABELS } from '../utils/format.js';

const PAGE_SIZE = 8;
// Charger la page suivante quand il reste moins de 3 vidéos à voir
const PREFETCH_THRESHOLD = 3;

export default function FeedPage() {
  const userId = useAuthStore((s) => s.user?.id);
  const authReady = useAuthStore((s) => s.status === 'ready');

  const [category, setCategory] = useState(null);
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [error, setError] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [done, setDone] = useState(false);

  const [active, setActive] = useState(0);
  const [activeReady, setActiveReady] = useState(false);
  const [muted, setMuted] = useState(true);
  const [pageVisible, setPageVisible] = useState(document.visibilityState === 'visible');
  const [sheet, setSheet] = useState(null); // { kind: 'offer' | 'comments', video }

  const containerRef = useRef(null);
  const requestId = useRef(0);
  const actions = useVideoActions(setItems);

  const loadPage = useCallback(async (reset, fromCursor) => {
    const id = ++requestId.current;
    if (reset) setStatus('loading');
    else setLoadingMore(true);
    try {
      const page = await videosApi.feed({ limit: PAGE_SIZE, ...(category ? { category } : {}), ...(fromCursor ? { cursor: fromCursor } : {}) });
      if (id !== requestId.current) return;
      setItems((prev) => {
        const base = reset ? [] : prev;
        const seen = new Set(base.map((v) => v.id));
        return [...base, ...page.items.filter((v) => !seen.has(v.id))];
      });
      setCursor(page.nextCursor);
      setDone(!page.nextCursor);
      setStatus('ready');
    } catch (err) {
      if (id !== requestId.current) return;
      setError(errorMessage(err, 'Impossible de charger le fil'));
      if (reset) setStatus('error');
    } finally {
      if (id === requestId.current) setLoadingMore(false);
    }
  }, [category]);

  // Rechargement : filtre changé, ou connexion / déconnexion (likes et abonnements propres au spectateur)
  useEffect(() => {
    if (!authReady) return;
    setActive(0);
    containerRef.current?.scrollTo({ top: 0 });
    loadPage(true);
  }, [loadPage, authReady, userId]);

  // Vidéo active = celle qui occupe au moins 60 % de l'écran
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActive(Number(entry.target.dataset.index));
            setActiveReady(false);
          }
        }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll('[data-index]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [items.length]);

  useEffect(() => {
    if (status === 'ready' && !done && !loadingMore && items.length - active <= PREFETCH_THRESHOLD) {
      loadPage(false, cursor);
    }
  }, [active, items.length, status, done, loadingMore, cursor, loadPage]);

  // Onglet en arrière-plan : couper la lecture et la bande passante
  useEffect(() => {
    const onVisibility = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const modeFor = (index) => {
    if (index === active) return pageVisible ? 'active' : 'next';
    if (index === active + 1) return 'next';
    return 'idle';
  };

  const sheetVideo = sheet && items.find((v) => v.id === sheet.video.id);

  return (
    <>
      <div className="feed__filters">
        <div className="chips" role="toolbar" aria-label="Filtrer par catégorie">
          <Chip active={!category} onClick={() => setCategory(null)}>Pour vous</Chip>
          {Object.entries(CATEGORY_LABELS).filter(([k]) => k !== 'autre').map(([key, label]) => (
            <Chip key={key} active={category === key} onClick={() => setCategory(key)}>{label}</Chip>
          ))}
        </div>
      </div>

      <main className="feed" ref={containerRef}>
        {status === 'loading' && (
          <div className="center" style={{ height: '100dvh' }}><Spinner size={36} /></div>
        )}
        {status === 'error' && (
          <div className="center" style={{ height: '100dvh' }}>
            <EmptyState icon="alert" title="Fil indisponible" action={<Button onClick={() => loadPage(true)}>Réessayer</Button>}>{error}</EmptyState>
          </div>
        )}
        {status === 'ready' && items.length === 0 && (
          <div className="center" style={{ height: '100dvh' }}>
            <EmptyState title="Rien pour l’instant">Aucune vidéo dans cette catégorie. Essayez « Pour vous ».</EmptyState>
          </div>
        )}

        {items.map((video, index) => (
          <div key={video.id} data-index={index}>
            <VideoCard
              video={video}
              mode={modeFor(index)}
              preloadNext={activeReady}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              onReady={() => setActiveReady(true)}
              onView={actions.view}
              onLike={() => actions.like(video)}
              onFollow={() => actions.follow(video)}
              onShare={() => actions.share(video)}
              onComments={() => setSheet({ kind: 'comments', video })}
              onOrder={() => setSheet({ kind: 'offer', video })}
            />
          </div>
        ))}

        {status === 'ready' && items.length > 0 && (
          <div className="feed__end">
            {loadingMore ? <Spinner /> : done ? 'Vous avez tout vu. Revenez bientôt !' : null}
          </div>
        )}
      </main>

      <CommentsSheet
        open={sheet?.kind === 'comments'}
        videoId={sheetVideo?.id}
        onClose={() => setSheet(null)}
        onCountChange={(n) => sheetVideo && actions.setComments(sheetVideo.id, n)}
      />
      <OfferBottomSheet
        open={sheet?.kind === 'offer'}
        offerId={sheetVideo?.offer?.id}
        videoId={sheetVideo?.id}
        onClose={() => setSheet(null)}
      />
    </>
  );
}
