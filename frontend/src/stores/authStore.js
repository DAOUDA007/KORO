import { create } from 'zustand';
import {
  clearSession, getRefreshToken, hasStoredSession, onSessionChange, refreshSession, setAccessToken, setSession,
} from '../api/client.js';
import { authApi, usersApi } from '../api/endpoints.js';

export const useAuthStore = create((set, get) => ({
  user: null,
  // idle -> loading -> ready (avec ou sans utilisateur)
  status: 'idle',

  /** Au démarrage : restaure la session depuis le refresh token persistant. */
  async bootstrap() {
    if (get().status !== 'idle') return;
    if (!hasStoredSession()) return set({ status: 'ready' });
    set({ status: 'loading' });
    try {
      await refreshSession();
      const { user } = await authApi.me();
      set({ user, status: 'ready' });
    } catch (err) {
      // Hors ligne : on garde le refresh token pour réessayer au prochain lancement
      if (!err?.response && hasStoredSession()) set({ status: 'ready', offlineBoot: true });
      else set({ user: null, status: 'ready' });
    }
  },

  async login(identifier, password) {
    const session = await authApi.login({ identifier, password });
    setSession(session);
    set({ user: session.user });
    return session.user;
  },

  async register(payload) {
    const session = await authApi.register(payload);
    setSession(session);
    set({ user: session.user });
    return session.user;
  },

  async logout() {
    const rt = getRefreshToken();
    clearSession();
    set({ user: null });
    if (rt) authApi.logout(rt).catch(() => {});
  },

  async becomeMerchant() {
    const { user, accessToken } = await usersApi.becomeMerchant();
    setAccessToken(accessToken);
    set({ user });
    return user;
  },

  setUser(user) {
    set({ user });
  },
}));

// Session perdue (refresh refusé) : l'interface repasse en mode visiteur
onSessionChange((event) => {
  if (event.type === 'logout') useAuthStore.setState({ user: null });
  if (event.type === 'session' && event.user) useAuthStore.setState({ user: event.user });
});

export const isMerchant = (user) => user?.role === 'creator_merchant' || user?.role === 'admin';
