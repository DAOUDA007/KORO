import { useEffect, useState } from 'react';
import { BottomSheet, Button, Field } from '../ui/index.jsx';
import OfferForm, { emptyOffer, offerToForm, useOfferForm } from './OfferForm.jsx';
import { offersApi, uploadFile } from '../../api/endpoints.js';
import { errorMessage } from '../../api/client.js';
import { toast } from '../../stores/uiStore.js';

/** Création ou édition d'une offre par son marchand. */
export default function OfferEditSheet({ open, offer, onClose, onSaved }) {
  const form = useOfferForm(emptyOffer);
  const [image, setImage] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    form.setValue(offer ? offerToForm(offer) : emptyOffer);
    setImage(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, offer]);

  async function save() {
    const body = form.validate();
    if (!body) return;
    setSaving(true);
    try {
      if (image) body.imageUrl = (await uploadFile(image)).url;
      const { offer: saved } = offer ? await offersApi.update(offer.id, body) : await offersApi.create(body);
      toast(offer ? 'Offre mise à jour' : 'Offre créée', 'success');
      onSaved(saved, !offer);
      onClose();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={offer ? 'Modifier l’offre' : 'Nouvelle offre'}
      footer={<Button block loading={saving} onClick={save}>{offer ? 'Enregistrer' : 'Créer l’offre'}</Button>}
    >
      <div className="form">
        <Field label="Photo" hint={offer?.imageUrl && !image ? 'Laisser vide pour garder la photo actuelle' : 'JPEG, PNG ou WebP'}>
          <input className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImage(e.target.files?.[0] ?? null)} />
        </Field>
        <OfferForm value={form.value} onChange={form.setValue} errors={form.errors} />
      </div>
    </BottomSheet>
  );
}
