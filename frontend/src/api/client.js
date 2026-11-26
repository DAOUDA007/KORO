import axios from 'axios';

export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api').replace(/\/$/, '');
const REFRESH_KEY = 'koro.refreshToken';

// Access token en mémoire uniquement (jamais en localStorage) ; refresh token persistant.
let accessToken = null;
const listeners = new Set();

export function getAccessToken() {
  return accessToken;
}

export function hasStoredSession() {
  return Boolean(localStorage.getItem(REFRESH_KEY));
}

/** Enregistre une session (connexion, inscription, refresh) et prévient les abonnés. */
export function setSession({ accessToken: at, refreshToken: rt, user }) {
  accessToken = at ?? null;
  if (rt) localStorage.setItem(REFRESH_KEY, rt);
  listeners.forEach((fn) => fn({ type: 'session', accessToken, user }));
}

export function setAccessToken(at) {
  accessToken = at;
  listeners.forEach((fn) => fn({ type: 'token', accessToken }));
}

export function clearSession() {
  accessToken = null;
  localStorage.removeItem(REFRESH_KEY);
  listeners.forEach((fn) => fn({ type: 'logout' }));
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

/** Abonnement aux changements de session (store d'auth, socket). */
export function onSessionChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const api = axios.create({ baseURL: API_URL, timeout: 20_000 });

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

// --- Rafraîchissement --------------------------------------------------------
// Une seule requête /auth/refresh à la fois : les requêtes concurrentes qui
// reçoivent 401 attendent la même promesse puis sont rejouées.
let refreshing = null;

async function doRefresh() {
  const sent = getRefreshToken();
  if (!sent) throw new Error('NO_REFRESH_TOKEN');
  try {
    const { data } = await axios.post(`${API_URL}/auth/refresh`, { refreshToken: sent }, { timeout: 15_000 });
    setSession(data);
    return data.accessToken;
  } catch (err) {
    // Hors ligne ou serveur injoignable : garder la session, réessayer plus tard
    if (!err.response) throw err;
    // Un autre onglet a déjà fait tourner le jeton : réessayer avec le nouveau
    const current = getRefreshToken();
    if (current && current !== sent) {
      const { data } = await axios.post(`${API_URL}/auth/refresh`, { refreshToken: current }, { timeout: 15_000 });
      setSession(data);
      return data.accessToken;
    }
    clearSession();
    throw err;
  }
}

export function refreshSession() {
  if (!refreshing) refreshing = doRefresh().finally(() => { refreshing = null; });
  return refreshing;
}

const REFRESHABLE = new Set(['TOKEN_EXPIRED', 'INVALID_TOKEN']);

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const { config, response } = error;
    const code = response?.data?.error?.code;
    if (response?.status === 401 && REFRESHABLE.has(code) && config && !config._retried && getRefreshToken()) {
      config._retried = true;
      try {
        const token = await refreshSession();
        config.headers.Authorization = `Bearer ${token}`;
        return api(config);
      } catch {
        // La session est perdue : l'erreur d'origine remonte
      }
    }
    return Promise.reject(error);
  },
);

/** Message lisible pour l'utilisateur à partir d'une erreur Axios. */
export function errorMessage(err, fallback = 'Une erreur est survenue') {
  if (!err?.response) return 'Connexion impossible. Vérifiez votre réseau.';
  const e = err.response.data?.error;
  if (e?.code === 'VALIDATION_ERROR' && e.details?.length) return e.details[0].message;
  return e?.message ?? fallback;
}

export function errorCode(err) {
  return err?.response?.data?.error?.code ?? (err?.response ? 'UNKNOWN' : 'NETWORK');
}
