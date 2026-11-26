import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import OfferTile from '../components/offers/OfferTile.jsx';
import OfferBottomSheet from '../components/offers/OfferBottomSheet.jsx';
import OfferEditSheet from '../components/offers/OfferEditSheet.jsx';
import OrderRow from '../components/offers/OrderRow.jsx';
import { Avatar, BottomSheet, Button, Chip, EmptyState, Field, Icon, Spinner } from '../components/ui/index.jsx';
import { authApi, conversationsApi, offersApi, ordersApi, uploadFile, usersApi } from '../api/endpoints.js';
import { errorMessage } from '../api/client.js';
import { useAuthGate, useCursorList } from '../hooks/index.js';
import { isMerchant, useAuthStore } from '../stores/authStore.js';
import { useChatStore } from '../stores/chatStore.js';
import { toast } from '../stores/uiStore.js';
import { useSocketEvent } from '../sockets/socketClient.js';
import { ORDER_STATUS_LABELS, formatCount, formatPrice } from '../utils/format.js';

function VideosTab({ userId }) {
  const list = useCursorList((cursor) => usersApi.videos(userId, { cursor, limit: 18 }), [userId]);
  if (!list.loading && list.items.length === 0) return <EmptyState icon="play" title="Aucune vidéo" />;
  return (
    <>
      <div className="video-grid">
        {list.items.map((v) => (
          <Link key={v.id} to={`/v/${v.id}`} className="video-thumb" aria-label={v.caption || 'Vidéo'}>
            {v.posterUrl ? <img src={v.posterUrl} alt="" loading="lazy" /> : null}
            <span className="video-thumb__stat"><Icon name="play" size={12} /> {formatCount(v.stats.views)}</span>
          </Link>
        ))}
      </div>
      {list.loading && <div className="center" style={{ minHeight: 100 }}><Spinner /></div>}
      {!list.loading && !list.done && <Button variant="ghost" block onClick={list.loadMore}>Voir plus</Button>}
    </>
  );
}

function OffersTab({ userId, self }) {
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(undefined); // undefined fermé, null création, objet édition
  const list = useCursorList(
    (cursor) => usersApi.offers(userId, { cursor, limit: 20, ...(self ? { includeInactive: 'true' } : {}) }),
    [userId, self],
  );

  async function toggle(offer) {
    try {
      const { offer: updated } = await offersApi.setActive(offer.id, !offer.isActive);
      list.setItems((items) => items.map((o) => (o.id === updated.id ? updated : o)));
      toast(updated.isActive ? 'Offre activée' : 'Offre désactivée', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  return (
    <>
      {self && (
        <Button block variant="secondary" onClick={() => setEditing(null)} style={{ marginBottom: 12 }}>
          <Icon name="plus" size={18} /> Nouvelle offre
        </Button>
      )}
      {!list.loading && list.items.length === 0 && <EmptyState icon="store" title="Aucune offre" />}
      <div className="offer-grid">
        {list.items.map((offer) => (
          <OfferTile key={offer.id} offer={offer} onClick={() => (self ? setEditing(offer) : setSelected(offer.id))}>
            {self && (
              <Button size="sm" block variant={offer.isActive ? 'ghost' : 'primary'} onClick={() => toggle(offer)}>
                {offer.isActive ? 'Désactiver' : 'Activer'}
              </Button>
            )}
          </OfferTile>
        ))}
      </div>
      {list.loading && <div className="center" style={{ minHeight: 100 }}><Spinner /></div>}
      {!list.loading && !list.done && <Button variant="ghost" block onClick={list.loadMore}>Voir plus</Button>}

      <OfferBottomSheet open={Boolean(selected)} offerId={selected} onClose={() => setSelected(null)} />
      <OfferEditSheet
        open={editing !== undefined}
        offer={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(saved, created) => list.setItems((items) => (created ? [saved, ...items] : items.map((o) => (o.id === saved.id ? saved : o))))}
      />
    </>
  );
}

function OrdersTab({ user }) {
  const merchant = isMerchant(user);
  const [role, setRole] = useState(merchant ? 'merchant' : 'buyer');
  const [status, setStatus] = useState(null);
  const list = useCursorList(
    (cursor) => ordersApi.list({ role, cursor, limit: 20, ...(status ? { status } : {}) }),
    [role, status],
  );

  // Mise à jour en direct quand l'autre partie fait avancer une commande
  useSocketEvent('order:updated', (order) => {
    list.setItems((items) => items.map((o) => (o.id === order.id ? { ...o, ...order } : o)));
  });

  const stats = useMemo(() => {
    const by = (s) => list.items.filter((o) => o.status === s);
    return {
      pending: by('pending').length,
      active: by('accepted').length + by('in_progress').length,
      revenue: by('completed').reduce((sum, o) => sum + o.totalAmount, 0),
    };
  }, [list.items]);

  return (
    <>
      {merchant && (
        <div className="tabs" role="tablist" style={{ marginBottom: 12 }}>
          <button type="button" role="tab" aria-selected={role === 'merchant'} onClick={() => setRole('merchant')}>Reçues</button>
          <button type="button" role="tab" aria-selected={role === 'buyer'} onClick={() => setRole('buyer')}>Passées</button>
        </div>
      )}
      {role === 'merchant' && (
        <div className="stat-tiles" style={{ marginBottom: 12 }}>
          <div className="stat-tile"><strong>{stats.pending}</strong><span>À accepter</span></div>
          <div className="stat-tile"><strong>{stats.active}</strong><span>En cours</span></div>
          <div className="stat-tile"><strong style={{ fontSize: '0.95rem' }}>{formatPrice(stats.revenue, 'XOF')}</strong><span>Encaissé (liste)</span></div>
        </div>
      )}
      <div className="chips" style={{ marginBottom: 12 }}>
        <Chip active={!status} onClick={() => setStatus(null)}>Toutes</Chip>
        {Object.entries(ORDER_STATUS_LABELS).map(([key, label]) => (
          <Chip key={key} active={status === key} onClick={() => setStatus(status === key ? null : key)}>{label}</Chip>
        ))}
      </div>
      {!list.loading && list.items.length === 0 && <EmptyState icon="bag" title="Aucune commande" />}
      {list.items.length > 0 && (
        <div className="card">
          {list.items.map((order) => (
            <OrderRow key={order.id} order={order} user={user} onChange={(u) => list.setItems((items) => items.map((o) => (o.id === u.id ? { ...o, ...u } : o)))} />
          ))}
        </div>
      )}
      {list.loading && <div className="center" style={{ minHeight: 100 }}><Spinner /></div>}
      {!list.loading && !list.done && <Button variant="ghost" block onClick={list.loadMore}>Voir plus</Button>}
    </>
  );
}

function EditProfileSheet({ open, user, onClose }) {
  const setUser = useAuthStore((s) => s.setUser);
  const [form, setForm] = useState(null);
  const [avatar, setAvatar] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({ displayName: user.profile.displayName, bio: user.profile.bio ?? '', city: user.profile.city ?? '', district: user.profile.district ?? '' });
      setAvatar(null);
    }
  }, [open, user]);

  async function save() {
    setSaving(true);
    try {
      const body = { ...form };
      if (avatar) body.avatarUrl = (await uploadFile(avatar)).url;
      const { user: updated } = await usersApi.updateMe(body);
      setUser(updated);
      toast('Profil mis à jour', 'success');
      onClose();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!form) return null;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <BottomSheet open={open} onClose={onClose} title="Modifier le profil" footer={<Button block loading={saving} onClick={save}>Enregistrer</Button>}>
      <div className="form">
        <Field label="Photo de profil">
          <input className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setAvatar(e.target.files?.[0] ?? null)} />
        </Field>
        <Field label="Nom affiché"><input className="input" value={form.displayName} onChange={set('displayName')} maxLength={60} /></Field>
        <Field label="Bio"><textarea className="textarea" value={form.bio} onChange={set('bio')} maxLength={300} /></Field>
        <div className="form-row">
          <Field label="Ville"><input className="input" value={form.city} onChange={set('city')} maxLength={80} /></Field>
          <Field label="Quartier"><input className="input" value={form.district} onChange={set('district')} maxLength={80} /></Field>
        </div>
      </div>
    </BottomSheet>
  );
}

export default function ProfilePage({ self: isSelfRoute }) {
  const { username } = useParams();
  const navigate = useNavigate();
  const requireAuth = useAuthGate();
  const me = useAuthStore((s) => s.user);
  const authReady = useAuthStore((s) => s.status === 'ready');
  const { logout, becomeMerchant, setUser } = useAuthStore.getState();
  const upsertConversation = useChatStore((s) => s.upsertConversation);

  const self = isSelfRoute || (me && username && me.username.toLowerCase() === username.toLowerCase());
  const [other, setOther] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('videos');
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!authReady) return;
    setError(null);
    if (self) {
      // Compteurs à jour pour son propre profil
      authApi.me().then(({ user }) => setUser(user)).catch(() => {});
    } else {
      setOther(null);
      usersApi.get(username).then(({ user }) => setOther(user)).catch((err) => setError(errorMessage(err, 'Profil introuvable')));
    }
  }, [self, username, authReady, setUser]);

  const profileUser = self ? me : other;
  const merchant = isMerchant(profileUser);

  // Onglet par défaut : un acheteur n'a ni vidéos ni offres, on montre ses commandes
  useEffect(() => {
    if (self && me && !isMerchant(me)) setTab('orders');
  }, [self, me]);

  if (error) return <main className="page"><EmptyState icon="alert" title="Profil indisponible">{error}</EmptyState></main>;
  if (!profileUser) return <div className="center" style={{ minHeight: '60dvh' }}><Spinner /></div>;

  const p = profileUser.profile;

  async function toggleFollow() {
    setBusy('follow');
    try {
      const following = !other.isFollowing;
      if (following) await usersApi.follow(other.id);
      else await usersApi.unfollow(other.id);
      setOther((o) => ({ ...o, isFollowing: following, profile: { ...o.profile, followersCount: o.profile.followersCount + (following ? 1 : -1) } }));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function message() {
    setBusy('message');
    try {
      const { conversation } = await conversationsApi.open({ recipientId: other.id });
      upsertConversation(conversation);
      navigate(`/messages/${conversation.id}`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function upgrade() {
    if (!window.confirm('Devenir vendeur ? Vous pourrez publier des vidéos et des offres.')) return;
    setBusy('upgrade');
    try {
      await becomeMerchant();
      toast('Vous êtes maintenant vendeur. Publiez votre première vidéo !', 'success');
      setTab('offers');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  const tabs = [
    ...(merchant ? [['videos', 'Vidéos'], ['offers', 'Offres']] : []),
    ...(self ? [['orders', 'Commandes']] : []),
  ];

  return (
    <main className="page">
      <section className="profile-head">
        <Avatar user={profileUser} size={88} />
        <h1>{p.displayName}</h1>
        <span className="muted">@{profileUser.username}{p.city ? ` · ${[p.district, p.city].filter(Boolean).join(', ')}` : ''}</span>
        {p.bio && <p>{p.bio}</p>}
        <div className="profile-stats">
          <div><strong>{formatCount(p.followersCount)}</strong><span>abonnés</span></div>
          <div><strong>{formatCount(p.followingCount)}</strong><span>abonnements</span></div>
          {merchant && <div><strong>{formatCount(p.videosCount)}</strong><span>vidéos</span></div>}
        </div>
        <div className="profile-actions">
          {self ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => setEditOpen(true)}>Modifier le profil</Button>
              {!merchant && <Button size="sm" loading={busy === 'upgrade'} onClick={upgrade}>Devenir vendeur</Button>}
              <Button size="sm" variant="ghost" onClick={() => { logout(); navigate('/'); }}>
                <Icon name="logout" size={18} /> Déconnexion
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant={other.isFollowing ? 'secondary' : 'primary'} loading={busy === 'follow'} onClick={() => requireAuth(toggleFollow)}>
                {other.isFollowing ? 'Abonné' : 'Suivre'}
              </Button>
              <Button size="sm" variant="secondary" loading={busy === 'message'} onClick={() => requireAuth(message)}>
                <Icon name="chat" size={18} /> Message
              </Button>
            </>
          )}
        </div>
      </section>

      {tabs.length > 1 && (
        <div className="tabs" role="tablist" style={{ marginBottom: 16 }}>
          {tabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>
          ))}
        </div>
      )}

      {tab === 'videos' && merchant && <VideosTab userId={profileUser.id} />}
      {tab === 'offers' && merchant && <OffersTab userId={profileUser.id} self={self} />}
      {tab === 'orders' && self && <OrdersTab user={me} />}
      {!merchant && !self && <EmptyState icon="user" title="Membre KORO">Ce membre ne vend pas encore sur KORO.</EmptyState>}

      {self && <EditProfileSheet open={editOpen} user={me} onClose={() => setEditOpen(false)} />}
    </main>
  );
}
