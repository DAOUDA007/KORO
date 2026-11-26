import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BottomSheet, Button, Field, Icon, Spinner } from '../ui/index.jsx';
import { conversationsApi, offersApi, ordersApi } from '../../api/endpoints.js';
import { errorCode, errorMessage } from '../../api/client.js';
import { useAuthGate } from '../../hooks/index.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useChatStore } from '../../stores/chatStore.js';
import { toast } from '../../stores/uiStore.js';
import { CATEGORY_LABELS, OFFER_TYPE_LABELS, formatPrice } from '../../utils/format.js';

const CTA = { product: 'Commander', service: 'Réserver ce service', booking: 'Réserver' };

/**
 * Fiche offre + commande en 2 clics :
 *   clic 1 « Commander » -> récapitulatif (quantité 1, note facultative)
 *   clic 2 « Confirmer »  -> commande créée, ouverture de la discussion.
 * L'offre est rechargée à l'ouverture : prix et stock toujours à jour.
 */
export default function OfferBottomSheet({ offerId, videoId, open, onClose }) {
  const navigate = useNavigate();
  const requireAuth = useAuthGate();
  const user = useAuthStore((s) => s.user);
  const upsertConversation = useChatStore((s) => s.upsertConversation);

  const [offer, setOffer] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [step, setStep] = useState('details');
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!open || !offerId) return undefined;
    let cancelled = false;
    setOffer(null);
    setLoadError(null);
    setStep('details');
    setQuantity(1);
    setNote('');
    offersApi
      .get(offerId)
      .then(({ offer: o }) => !cancelled && setOffer(o))
      .catch((err) => !cancelled && setLoadError(errorMessage(err, 'Offre indisponible')));
    return () => {
      cancelled = true;
    };
  }, [open, offerId]);

  const isOwner = offer && user?.id === offer.merchant.id;
  const outOfStock = offer?.stock === 0;
  const maxQty = offer?.stock ?? 99;

  async function confirmOrder() {
    setBusy('order');
    try {
      const { order } = await ordersApi.create({ offerId, quantity, note, videoId });
      toast('Commande envoyée au vendeur', 'success');
      onClose();
      navigate(`/messages/${order.conversationId}`);
    } catch (err) {
      toast(errorMessage(err, 'Commande impossible'), 'error');
      // Stock épuisé entre-temps : rafraîchir la fiche
      if (errorCode(err) === 'OUT_OF_STOCK') offersApi.get(offerId).then(({ offer: o }) => setOffer(o)).catch(() => {});
      setStep('details');
    } finally {
      setBusy(null);
    }
  }

  async function chat() {
    setBusy('chat');
    try {
      const { conversation } = await conversationsApi.open({ offerId, videoId });
      upsertConversation(conversation);
      onClose();
      navigate(`/messages/${conversation.id}`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  let body;
  if (loadError) body = <p className="alert">{loadError}</p>;
  else if (!offer) body = <div className="center" style={{ minHeight: 200 }}><Spinner /></div>;
  else if (step === 'confirm') {
    body = (
      <div className="form">
        <div className="offer-card-msg">
          {offer.imageUrl && <img src={offer.imageUrl} alt="" />}
          <div>
            <strong>{offer.title}</strong>
            <div className="muted">{formatPrice(offer.priceAmount, offer.currency)} l’unité</div>
          </div>
        </div>
        <div className="order-total">
          <span>Quantité</span>
          <div className="stepper">
            <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} aria-label="Diminuer">−</button>
            <output aria-live="polite">{quantity}</output>
            <button type="button" onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))} aria-label="Augmenter" disabled={quantity >= maxQty}>+</button>
          </div>
        </div>
        <Field label="Note pour le vendeur (facultatif)" hint="Taille, couleur, adresse de livraison, créneau…">
          <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} />
        </Field>
        <div className="order-total">
          <span>Total</span>
          <span className="offer-sheet__price" style={{ margin: 0 }}>{formatPrice(offer.priceAmount * quantity, offer.currency)}</span>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
          Le paiement se fait directement avec le vendeur (à la livraison ou au rendez-vous).
        </p>
      </div>
    );
  } else {
    body = (
      <>
        {offer.imageUrl && <img className="offer-sheet__media" src={offer.imageUrl} alt="" />}
        <h3>{offer.title}</h3>
        <div className="offer-sheet__price">{formatPrice(offer.priceAmount, offer.currency)}</div>
        <div className="offer-sheet__facts">
          <span className="fact">{OFFER_TYPE_LABELS[offer.type]}</span>
          <span className="fact">{CATEGORY_LABELS[offer.category] ?? offer.category}</span>
          {(offer.city || offer.district) && (
            <span className="fact"><Icon name="pin" size={14} />{[offer.district, offer.city].filter(Boolean).join(', ')}</span>
          )}
          {offer.stock !== null && (
            <span className={`fact ${offer.stock <= 3 ? 'fact--warn' : ''}`}>
              {offer.stock === 0 ? 'Rupture de stock' : `${offer.stock} en stock`}
            </span>
          )}
          {!offer.isActive && <span className="fact fact--warn">Désactivée</span>}
        </div>
        {offer.description && <p style={{ whiteSpace: 'pre-wrap' }}>{offer.description}</p>}
        <p className="muted">Proposé par <strong>{offer.merchant.displayName}</strong> (@{offer.merchant.username})</p>
      </>
    );
  }

  let footer = null;
  if (offer && !isOwner) {
    footer = step === 'confirm' ? (
      <>
        <Button block loading={busy === 'order'} onClick={confirmOrder}>
          Confirmer · {formatPrice(offer.priceAmount * quantity, offer.currency)}
        </Button>
        <Button block variant="ghost" onClick={() => setStep('details')} disabled={Boolean(busy)}>Retour</Button>
      </>
    ) : (
      <>
        <Button block disabled={outOfStock || !offer.isActive} onClick={() => requireAuth(() => setStep('confirm'))}>
          <Icon name="bag" size={20} />
          {outOfStock ? 'Rupture de stock' : CTA[offer.type]}
        </Button>
        <Button block variant="secondary" loading={busy === 'chat'} onClick={() => requireAuth(chat)}>
          <Icon name="chat" size={20} /> Discuter avec le vendeur
        </Button>
      </>
    );
  } else if (isOwner) {
    footer = <p className="muted" style={{ margin: 0, textAlign: 'center' }}>C’est votre offre. Gérez-la depuis votre profil.</p>;
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={step === 'confirm' ? 'Confirmer la commande' : 'Offre'} footer={footer}>
      {body}
    </BottomSheet>
  );
}
