import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import OfferForm, { useOfferForm } from '../components/offers/OfferForm.jsx';
import { Button, EmptyState, Field, Icon } from '../components/ui/index.jsx';
import { offersApi, uploadFile, usersApi, videosApi } from '../api/endpoints.js';
import { errorMessage } from '../api/client.js';
import { isMerchant, useAuthStore } from '../stores/authStore.js';
import { toast } from '../stores/uiStore.js';
import { CATEGORY_LABELS, formatPrice } from '../utils/format.js';

const MAX_MB = 50;
const POSTER_WIDTH = 540;

/** Extrait une image de la vidéo locale (miniature légère, sans aller-retour serveur). */
function capturePoster(videoEl) {
  return new Promise((resolve) => {
    const ratio = videoEl.videoHeight / videoEl.videoWidth || 16 / 9;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(POSTER_WIDTH, videoEl.videoWidth || POSTER_WIDTH);
    canvas.height = Math.round(canvas.width * ratio);
    try {
      canvas.getContext('2d').drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => resolve(blob ? new File([blob], 'poster.jpg', { type: 'image/jpeg' }) : null), 'image/jpeg', 0.72);
    } catch {
      resolve(null);
    }
  });
}

export default function PublishPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const becomeMerchant = useAuthStore((s) => s.becomeMerchant);

  const [source, setSource] = useState('file');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [meta, setMeta] = useState({ duration: null, poster: null });
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState('autre');
  const [city, setCity] = useState(user?.profile.city ?? '');
  const [district, setDistrict] = useState(user?.profile.district ?? '');
  const [offerMode, setOfferMode] = useState('none');
  const [myOffers, setMyOffers] = useState([]);
  const [offerId, setOfferId] = useState('');
  const offerForm = useOfferForm();
  const [step, setStep] = useState(null); // texte de progression
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const previewRef = useRef(null);

  useEffect(() => {
    if (!isMerchant(user)) return;
    usersApi.offers(user.id, { limit: 50 }).then(({ items }) => setMyOffers(items)).catch(() => {});
  }, [user]);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  if (!isMerchant(user)) {
    return (
      <main className="page">
        <EmptyState
          icon="store"
          title="Vendez avec la vidéo"
          action={<Button onClick={() => becomeMerchant().then(() => toast('Compte vendeur activé', 'success')).catch((e) => toast(errorMessage(e), 'error'))}>Devenir vendeur</Button>}
        >
          Publiez des vidéos courtes, épinglez vos produits ou services et recevez des commandes directement dans vos messages.
        </EmptyState>
      </main>
    );
  }

  function onPick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('video/')) return setError('Choisissez un fichier vidéo');
    if (f.size > MAX_MB * 1024 * 1024) return setError(`Vidéo trop lourde (max ${MAX_MB} Mo). Raccourcissez-la ou compressez-la.`);
    setError(null);
    setFile(f);
    setMeta({ duration: null, poster: null });
    setPreview(URL.createObjectURL(f));
  }

  async function onPreviewLoaded() {
    const el = previewRef.current;
    if (!el) return;
    const duration = Number.isFinite(el.duration) ? Math.max(1, Math.round(el.duration)) : null;
    el.currentTime = Math.min(0.5, (el.duration || 1) / 2);
    el.addEventListener('seeked', async () => setMeta({ duration, poster: await capturePoster(el) }), { once: true });
  }

  async function submit(e) {
    e.preventDefault();
    setError(null);
    if (source === 'file' && !file) return setError('Ajoutez une vidéo');
    if (source === 'url' && !/^https?:\/\/.+/.test(videoUrl.trim())) return setError('URL de vidéo invalide (http ou https)');
    if (meta.duration && meta.duration > 600) return setError('10 minutes maximum');

    let newOffer = null;
    if (offerMode === 'new') {
      newOffer = offerForm.validate();
      if (!newOffer) return setError('Complétez l’offre');
    }
    if (offerMode === 'existing' && !offerId) return setError('Choisissez une offre');

    try {
      let url = videoUrl.trim();
      let posterUrl = null;
      if (source === 'file') {
        setStep('Envoi de la vidéo…');
        url = (await uploadFile(file, setProgress)).url;
        if (meta.poster) {
          setStep('Envoi de la miniature…');
          posterUrl = (await uploadFile(meta.poster)).url;
        }
      }
      let pinned = offerMode === 'existing' ? offerId : null;
      if (newOffer) {
        setStep('Création de l’offre…');
        pinned = (await offersApi.create(newOffer)).offer.id;
      }
      setStep('Publication…');
      const { video } = await videosApi.create({
        videoUrl: url,
        posterUrl,
        caption: caption.trim(),
        category,
        city: city.trim() || null,
        district: district.trim() || null,
        ...(meta.duration ? { durationSeconds: meta.duration } : {}),
        ...(pinned ? { offerId: pinned } : {}),
      });
      toast('Vidéo publiée !', 'success');
      navigate(`/v/${video.id}`);
    } catch (err) {
      setError(errorMessage(err, 'Publication impossible'));
    } finally {
      setStep(null);
      setProgress(0);
    }
  }

  return (
    <main className="page">
      <header className="page__header"><h1>Publier</h1></header>
      <form className="form" onSubmit={submit}>
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={source === 'file'} onClick={() => setSource('file')}>Depuis l’appareil</button>
          <button type="button" role="tab" aria-selected={source === 'url'} onClick={() => setSource('url')}>Lien vidéo</button>
        </div>

        {source === 'file' ? (
          <label className="dropzone">
            {preview ? (
              <video ref={previewRef} src={preview} muted playsInline controls preload="metadata" onLoadedData={onPreviewLoaded} />
            ) : (
              <>
                <Icon name="upload" size={36} />
                <strong>Choisir une vidéo</strong>
                <span>Format vertical conseillé · {MAX_MB} Mo max</span>
              </>
            )}
            <input type="file" accept="video/mp4,video/webm,video/quicktime" className="visually-hidden" onChange={onPick} />
          </label>
        ) : (
          <Field label="URL de la vidéo (MP4)" hint="Hébergée sur votre CDN ou stockage objet">
            <input className="input" type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://…/video.mp4" />
          </Field>
        )}

        <Field label="Légende">
          <textarea className="textarea" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={500} placeholder="Décrivez votre produit, ajoutez des #hashtags" />
        </Field>
        <Field label="Catégorie">
          <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
            {Object.entries(CATEGORY_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </Field>
        <div className="form-row">
          <Field label="Ville"><input className="input" value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} /></Field>
          <Field label="Quartier"><input className="input" value={district} onChange={(e) => setDistrict(e.target.value)} maxLength={80} /></Field>
        </div>

        <fieldset className="card" style={{ padding: 14, display: 'grid', gap: 12, margin: 0 }}>
          <legend style={{ fontWeight: 700, padding: '0 6px' }}>Offre liée à la vidéo</legend>
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={offerMode === 'none'} onClick={() => setOfferMode('none')}>Aucune</button>
            <button type="button" role="tab" aria-selected={offerMode === 'existing'} onClick={() => setOfferMode('existing')} disabled={!myOffers.length}>Existante</button>
            <button type="button" role="tab" aria-selected={offerMode === 'new'} onClick={() => setOfferMode('new')}>Nouvelle</button>
          </div>
          {offerMode === 'existing' && (
            <Field label="Choisir une offre">
              <select className="select" value={offerId} onChange={(e) => setOfferId(e.target.value)}>
                <option value="">—</option>
                {myOffers.map((o) => <option key={o.id} value={o.id}>{o.title} · {formatPrice(o.priceAmount, o.currency)}</option>)}
              </select>
            </Field>
          )}
          {offerMode === 'new' && <OfferForm value={offerForm.value} onChange={offerForm.setValue} errors={offerForm.errors} />}
          {offerMode === 'none' && <p className="muted" style={{ margin: 0 }}>Les spectateurs verront un bouton « Commander » si vous liez une offre.</p>}
        </fieldset>

        {error && <p className="alert" role="alert">{error}</p>}
        {step && (
          <div role="status">
            <p className="muted" style={{ margin: '0 0 6px' }}>{step}{step.startsWith('Envoi de la vidéo') ? ` ${Math.round(progress * 100)} %` : ''}</p>
            {step.startsWith('Envoi de la vidéo') && <div className="progress"><span style={{ width: `${progress * 100}%` }} /></div>}
          </div>
        )}
        <Button type="submit" block loading={Boolean(step)}>Publier la vidéo</Button>
      </form>
    </main>
  );
}
