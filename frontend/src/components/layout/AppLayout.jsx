import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { Icon, Spinner, Toasts } from '../ui/index.jsx';
import { useAuthStore } from '../../stores/authStore.js';
import { useChatStore } from '../../stores/chatStore.js';
import { useSocketStatus } from '../../sockets/socketClient.js';

const NAV = [
  { to: '/', label: 'Découvrir', icon: 'home', end: true },
  { to: '/explore', label: 'Offres', icon: 'compass' },
  { to: '/publish', label: 'Publier', icon: 'plus', publish: true },
  { to: '/messages', label: 'Messages', icon: 'chat', badge: true },
  { to: '/profile', label: 'Profil', icon: 'user' },
];

function BottomNav({ overlay }) {
  const unread = useChatStore((s) => s.unreadTotal);
  return (
    <nav className={`bottom-nav ${overlay ? 'bottom-nav--overlay' : ''}`} aria-label="Navigation principale">
      {NAV.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} className="bottom-nav__item">
          {item.publish ? (
            <span className="bottom-nav__publish">
              <Icon name="plus" size={22} />
            </span>
          ) : (
            <Icon name={item.icon} size={24} />
          )}
          <span className={item.publish ? 'visually-hidden' : ''}>{item.label}</span>
          {item.badge && unread > 0 && (
            <span className="bottom-nav__badge" aria-label={`${unread} non lus`}>{unread > 99 ? '99+' : unread}</span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

/** Bandeau discret : hors ligne, ou reconnexion temps réel en cours. */
function NetworkBanner() {
  const [online, setOnline] = useState(navigator.onLine);
  const user = useAuthStore((s) => s.user);
  const socketStatus = useSocketStatus();

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  if (!online) return <div className="net-banner" role="status">Hors ligne · les messages partiront au retour du réseau</div>;
  if (user && socketStatus === 'connecting') return <div className="net-banner" role="status">Reconnexion…</div>;
  return null;
}

export default function AppLayout() {
  const { pathname } = useLocation();
  // Sur le feed et dans une discussion, la vidéo / le clavier occupent l'écran
  const isFeed = pathname === '/';
  const isChatRoom = /^\/messages\/.+/.test(pathname);

  return (
    <div className="app">
      <NetworkBanner />
      <Outlet />
      {!isChatRoom && <BottomNav overlay={isFeed} />}
      <Toasts />
    </div>
  );
}

/** Garde de route : redirige vers la connexion en mémorisant la destination. */
export function RequireAuth({ children }) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const location = useLocation();
  if (status !== 'ready') {
    return (
      <div className="center">
        <Spinner />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return children;
}
