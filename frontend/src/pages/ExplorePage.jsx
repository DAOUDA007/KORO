import { useState } from 'react';
import OfferTile from '../components/offers/OfferTile.jsx';
import OfferBottomSheet from '../components/offers/OfferBottomSheet.jsx';
import { Button, Chip, EmptyState, Icon, Spinner } from '../components/ui/index.jsx';
import { offersApi } from '../api/endpoints.js';
import { errorMessage } from '../api/client.js';
import { useCursorList, useDebounced } from '../hooks/index.js';
import { CATEGORY_LABELS, OFFER_TYPE_LABELS } from '../utils/format.js';

export default function ExplorePage() {
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [category, setCategory] = useState(null);
  const [type, setType] = useState(null);
  const [selected, setSelected] = useState(null);
  const query = useDebounced(q.trim());
  const cityQuery = useDebounced(city.trim());

  const list = useCursorList(
    (cursor) => offersApi.list({
      limit: 20, cursor, ...(query ? { q: query } : {}), ...(cityQuery ? { city: cityQuery } : {}),
      ...(category ? { category } : {}), ...(type ? { type } : {}),
    }),
    [query, cityQuery, category, type],
  );

  return (
    <main className="page">
      <header className="page__header">
        <h1>Offres près de vous</h1>
      </header>

      <div className="search">
        <Icon name="search" size={20} />
        <input className="input" type="search" placeholder="Robe, garba, coiffure…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une offre" />
      </div>
      <div className="search">
        <Icon name="pin" size={20} />
        <input className="input" placeholder="Ville (ex. Abidjan)" value={city} onChange={(e) => setCity(e.target.value)} aria-label="Filtrer par ville" />
      </div>

      <div className="chips" style={{ marginBottom: 8 }}>
        <Chip active={!type} onClick={() => setType(null)}>Tout</Chip>
        {Object.entries(OFFER_TYPE_LABELS).map(([key, label]) => (
          <Chip key={key} active={type === key} onClick={() => setType(type === key ? null : key)}>{label}</Chip>
        ))}
      </div>
      <div className="chips" style={{ marginBottom: 16 }}>
        {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
          <Chip key={key} active={category === key} onClick={() => setCategory(category === key ? null : key)}>{label}</Chip>
        ))}
      </div>

      {list.error && list.items.length === 0 && (
        <EmptyState icon="alert" title="Chargement impossible" action={<Button onClick={list.reload}>Réessayer</Button>}>{errorMessage(list.error)}</EmptyState>
      )}
      {!list.loading && !list.error && list.items.length === 0 && (
        <EmptyState icon="store" title="Aucune offre">Essayez une autre recherche ou une autre ville.</EmptyState>
      )}

      <div className="offer-grid">
        {list.items.map((offer) => (
          <OfferTile key={offer.id} offer={offer} onClick={() => setSelected(offer.id)} />
        ))}
      </div>

      {list.loading && <div className="center" style={{ minHeight: 120 }}><Spinner /></div>}
      {!list.loading && !list.done && list.items.length > 0 && (
        <Button variant="secondary" block onClick={list.loadMore} style={{ marginTop: 16 }}>Voir plus</Button>
      )}

      <OfferBottomSheet open={Boolean(selected)} offerId={selected} onClose={() => setSelected(null)} />
    </main>
  );
}
