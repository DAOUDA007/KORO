import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import VideoCard from '../components/feed/VideoCard.jsx';
import CommentsSheet from '../components/feed/CommentsSheet.jsx';
import OfferBottomSheet from '../components/offers/OfferBottomSheet.jsx';
import { useVideoActions } from '../components/feed/useVideoActions.js';
import { Button, EmptyState, Spinner } from '../components/ui/index.jsx';
import { videosApi } from '../api/endpoints.js';
import { errorMessage } from '../api/client.js';
import { useAuthStore } from '../stores/authStore.js';

/** Vidéo seule : cible des liens partagés (/v/:id). */
export default function VideoPage() {
  const { id } = useParams();
  const authReady = useAuthStore((s) => s.status === 'ready');
  const userId = useAuthStore((s) => s.user?.id);
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);
  const [muted, setMuted] = useState(true);
  const [sheet, setSheet] = useState(null);
  const actions = useVideoActions(setItems);

  useEffect(() => {
    if (!authReady) return;
    setError(null);
    videosApi.get(id).then(({ video }) => setItems([video])).catch((err) => setError(errorMessage(err, 'Vidéo introuvable')));
  }, [id, authReady, userId]);

  const video = items[0];
  if (error) {
    return (
      <div className="page">
        <EmptyState icon="alert" title="Vidéo indisponible" action={<Link to="/"><Button>Voir le fil</Button></Link>}>{error}</EmptyState>
      </div>
    );
  }
  if (!video) return <div className="center" style={{ height: '100dvh' }}><Spinner /></div>;

  return (
    <main className="feed">
      <VideoCard
        video={video}
        mode="active"
        preloadNext={false}
        muted={muted}
        onToggleMute={() => setMuted((m) => !m)}
        onReady={() => {}}
        onView={actions.view}
        onLike={() => actions.like(video)}
        onFollow={() => actions.follow(video)}
        onShare={() => actions.share(video)}
        onComments={() => setSheet('comments')}
        onOrder={() => setSheet('offer')}
      />
      <CommentsSheet open={sheet === 'comments'} videoId={video.id} onClose={() => setSheet(null)} onCountChange={(n) => actions.setComments(video.id, n)} />
      <OfferBottomSheet open={sheet === 'offer'} offerId={video.offer?.id} videoId={video.id} onClose={() => setSheet(null)} />
    </main>
  );
}
