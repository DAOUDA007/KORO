import { useState } from 'react';
import { Field } from '../ui/index.jsx';
import { CATEGORY_LABELS, OFFER_TYPE_LABELS } from '../../utils/format.js';

export const emptyOffer = {
  type: 'product', title: '', price: '', stock: '', description: '', category: 'autre', city: '', district: '',
};

export function offerToForm(o) {
  return {
    type: o.type,
    title: o.title,
    price: String(o.priceAmount),
    stock: o.stock === null ? '' : String(o.stock),
    description: o.description,
    category: o.category,
    city: o.city ?? '',
    district: o.district ?? '',
  };
}

/** Valide le formulaire et produit le corps d'API (montants XOF entiers). */
export function formToOffer(f) {
  const errors = {};
  const price = Number(String(f.price).replace(/\s/g, ''));
  if (f.title.trim().length < 2) errors.title = '2 caractères minimum';
  if (!Number.isInteger(price) || price < 0) errors.price = 'Prix entier en F CFA';
  const stock = f.stock === '' ? null : Number(f.stock);
  if (stock !== null && (!Number.isInteger(stock) || stock < 0)) errors.stock = 'Nombre entier ≥ 0, ou vide si illimité';
  return {
    errors,
    body: {
      type: f.type,
      title: f.title.trim(),
      priceAmount: price,
      currency: 'XOF',
      stock,
      description: f.description.trim(),
      category: f.category,
      city: f.city.trim() || null,
      district: f.district.trim() || null,
    },
  };
}

/** Champs d'une offre, contrôlés par le parent. */
export default function OfferForm({ value, onChange, errors = {} }) {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value });
  return (
    <div className="form">
      <Field label="Type d’offre">
        <select className="select" value={value.type} onChange={set('type')}>
          {Object.entries(OFFER_TYPE_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </Field>
      <Field label="Titre" error={errors.title}>
        <input className="input" value={value.title} onChange={set('title')} maxLength={120} required />
      </Field>
      <div className="form-row">
        <Field label="Prix (F CFA)" error={errors.price}>
          <input className="input" inputMode="numeric" value={value.price} onChange={set('price')} required />
        </Field>
        <Field label="Stock" error={errors.stock} hint="Vide = illimité">
          <input className="input" inputMode="numeric" value={value.stock} onChange={set('stock')} />
        </Field>
      </div>
      <Field label="Catégorie">
        <select className="select" value={value.category} onChange={set('category')}>
          {Object.entries(CATEGORY_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </Field>
      <div className="form-row">
        <Field label="Ville">
          <input className="input" value={value.city} onChange={set('city')} maxLength={80} />
        </Field>
        <Field label="Quartier">
          <input className="input" value={value.district} onChange={set('district')} maxLength={80} />
        </Field>
      </div>
      <Field label="Description">
        <textarea className="textarea" value={value.description} onChange={set('description')} maxLength={2000} />
      </Field>
    </div>
  );
}

export function useOfferForm(initial = emptyOffer) {
  const [value, setValue] = useState(initial);
  const [errors, setErrors] = useState({});
  return {
    value,
    setValue,
    errors,
    validate() {
      const result = formToOffer(value);
      setErrors(result.errors);
      return Object.keys(result.errors).length ? null : result.body;
    },
  };
}
