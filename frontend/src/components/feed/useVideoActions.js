import { useCallback } from 'react';
import { usersApi, videosApi } from '../../api/endpoints.js';
import { errorMessage } from '../../api/client.js';
import { useAuthGate } from '../../hooks/index.js';
import { toast } from '../../stores/uiStore.js';

/** Actions sur les vidéos d'une liste, avec mise à jour optimiste. */
export function useVideoActions(setItems) {
  const requireAuth = useAuthGate();

  const patch = useCallback(
    (match, fn) => setItems((items) => items.map((v) => (match(v) ? fn(v) : v))),
    [setItems],
  );

  const like = (video) =>
    requireAuth(async () => {
      const liked = !video.viewer?.liked;
      const byId = (v) => v.id === video.id;
      patch(byId, (v) => ({ ...v, viewer: { ...v.viewer, liked }, stats: { ...v.stats, likes: v.stats.likes + (liked ? 1 : -1) } }));
      try {
        const r = liked ? await videosApi.like(video.id) : await videosApi.unlike(video.id);
        patch(byId, (v) => ({ ...v, viewer: { ...v.viewer, liked: r.liked }, stats: { ...v.stats, likes: r.likes } }));
      } catch (err) {
        patch(byId, (v) => ({ ...v, viewer: { ...v.viewer, liked: !liked }, stats: { ...v.stats, likes: video.stats.likes } }));
        toast(errorMessage(err), 'error');
      }
    });

  const follow = (video) =>
    requireAuth(async () => {
      const sameCreator = (v) => v.creator.id === video.creator.id;
      patch(sameCreator, (v) => ({ ...v, viewer: { ...v.viewer, followingCreator: true } }));
      try {
        await usersApi.follow(video.creator.id);
        toast(`Vous suivez ${video.creator.displayName}`, 'success');
      } catch (err) {
        patch(sameCreator, (v) => ({ ...v, viewer: { ...v.viewer, followingCreator: false } }));
        toast(errorMessage(err), 'error');
      }
    });

  const share = async (video) => {
    const url = `${window.location.origin}/v/${video.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${video.creator.displayName} sur KORO`, text: video.caption, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast('Lien copié', 'success');
      }
    } catch (err) {
      if (err?.name === 'AbortError') return; // partage annulé par l'utilisateur
      toast('Partage impossible', 'error');
      return;
    }
    try {
      const { shares } = await videosApi.share(video.id);
      patch((v) => v.id === video.id, (v) => ({ ...v, stats: { ...v.stats, shares } }));
    } catch {
      // Le compteur n'est pas critique
    }
  };

  const view = (id) => {
    videosApi.view(id).catch(() => {});
  };

  const setComments = (id, comments) => patch((v) => v.id === id, (v) => ({ ...v, stats: { ...v.stats, comments } }));

  return { like, follow, share, view, setComments };
}
