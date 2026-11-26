import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore.js';

/**
 * Exécute une action réservée aux membres, ou redirige vers la connexion en
 * mémorisant la page courante. Usage : requireAuth(() => like()).
 */
export function useAuthGate() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(
    (action) => {
      if (!user) {
        navigate('/login', { state: { from: location.pathname + location.search } });
        return undefined;
      }
      return action();
    },
    [user, navigate, location],
  );
}

export function useDebounced(value, ms = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/**
 * Liste paginée par curseur. `fetchPage(cursor)` renvoie { items, nextCursor }.
 * Se recharge quand une des `deps` change.
 */
export function useCursorList(fetchPage, deps) {
  const [state, setState] = useState({ items: [], cursor: null, loading: true, error: null, done: false });
  // Ignore les réponses d'une requête dépassée (filtre changé entre-temps)
  const requestId = useRef(0);

  const load = useCallback(
    async (reset) => {
      const id = ++requestId.current;
      setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const page = await fetchPage(reset ? undefined : state.cursor ?? undefined);
        if (id !== requestId.current) return;
        setState((s) => {
          const base = reset ? [] : s.items;
          const seen = new Set(base.map((x) => x.id));
          return {
            items: [...base, ...page.items.filter((x) => !seen.has(x.id))],
            cursor: page.nextCursor,
            loading: false,
            error: null,
            done: !page.nextCursor,
          };
        });
      } catch (error) {
        if (id !== requestId.current) return;
        setState((s) => ({ ...s, loading: false, error }));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.cursor, ...deps],
  );

  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const setItems = useCallback((updater) => setState((s) => ({ ...s, items: updater(s.items) })), []);

  return { ...state, loadMore: () => !state.loading && !state.done && load(false), reload: () => load(true), setItems };
}
