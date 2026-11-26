import { Icon } from '../ui/index.jsx';
import { formatPrice } from '../../utils/format.js';

export default function OfferTile({ offer, onClick, children }) {
  return (
    <div className={`offer-tile ${offer.isActive ? '' : 'offer-tile--inactive'}`}>
      <button type="button" onClick={onClick} style={{ all: 'unset', cursor: 'pointer', display: 'grid' }}>
        {offer.imageUrl ? (
          <img src={offer.imageUrl} alt="" loading="lazy" />
        ) : (
          <span className="offer-tile__ph"><Icon name="store" size={32} /></span>
        )}
        <span className="offer-tile__body">
          <span className="offer-tile__title">{offer.title}</span>
          <span className="offer-tile__price">{formatPrice(offer.priceAmount, offer.currency)}</span>
          <span className="offer-tile__meta">
            {offer.merchant?.displayName}
            {offer.city ? ` · ${offer.city}` : ''}
            {offer.stock === 0 ? ' · Rupture' : ''}
          </span>
        </span>
      </button>
      {children && <div style={{ padding: '0 10px 10px' }}>{children}</div>}
    </div>
  );
}
