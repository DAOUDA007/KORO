import { io } from 'socket.io-client';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { getAccessToken, refreshSession } from '../api/client.js';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL ?? 'http://localhost:4000';

let socket = null;
const statusListeners = new Set();
// Écouteurs applicatifs : event -> Set<fn>. Survivent aux changements de socket.
const handlers = new Map();
let status = 'disconnected'; // disconnected | connecting | connected

function setStatus(next) {
  status = next;
  statusListeners.forEach((fn) => fn());
}

/** Ouvre la connexion (idempotent). Le jeton est relu à chaque (re)connexion. */
export function connectSocket() {
  if (socket) {
    if (!socket.connected && !socket.active) socket.connect();
    return socket;
  }

  socket = io(SOCKET_URL, {
    auth: (cb) => cb({ token: getAccessToken() }),
    // WebSocket d'abord, long-polling si un proxy opérateur le bloque
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1_000,
    reconnectionDelayMax: 10_000,
    randomizationFactor: 0.5,
    timeout: 15_000,
  });

  setStatus('connecting');
  socket.onAny((event, ...args) => handlers.get(event)?.forEach((fn) => fn(...args)));
  socket.on('connect', () => {
    setStatus('connected');
    handlers.get('connect')?.forEach((fn) => fn());
  });
  socket.on('disconnect', () => setStatus(socket?.active ? 'connecting' : 'disconnected'));
  socket.io.on('reconnect_attempt', () => setStatus('connecting'));

  // Un refus du middleware d'auth ne relance pas la reconnexion automatique :
  // on rafraîchit la session puis on se reconnecte nous-mêmes.
  socket.on('connect_error', async (err) => {
    if (err.message === 'TOKEN_EXPIRED' || err.message === 'INVALID_TOKEN' || err.message === 'UNAUTHORIZED') {
      setStatus('connecting');
      try {
        await refreshSession();
        socket?.connect();
      } catch {
        setStatus('disconnected');
      }
    }
  });

  return socket;
}

export function disconnectSocket() {
  if (!socket) return;
  socket.removeAllListeners();
  socket.disconnect();
  socket = null;
  setStatus('disconnected');
}

export function getSocket() {
  return socket;
}

export function isSocketConnected() {
  return Boolean(socket?.connected);
}

/** emit avec accusé et délai : résout { ok, ... } ou rejette sur expiration. */
export function emitWithAck(event, payload, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    if (!socket?.connected) return reject(new Error('OFFLINE'));
    socket.timeout(timeoutMs).emit(event, payload, (err, response) => {
      if (err) reject(new Error('TIMEOUT'));
      else resolve(response);
    });
  });
}

/** emit sans attente (typing, accusés). Ignoré hors ligne. */
export function emitQuiet(event, payload) {
  if (socket?.connected) socket.emit(event, payload);
}

/**
 * Abonnement à un événement serveur, indépendant de l'instance de socket :
 * fonctionne même si le composant monte avant la connexion ou après une
 * reconnexion avec un nouveau socket.
 */
export function subscribe(event, fn) {
  if (!handlers.has(event)) handlers.set(event, new Set());
  handlers.get(event).add(fn);
  return () => handlers.get(event)?.delete(fn);
}

/** Hook : abonnement à un événement serveur pendant la vie du composant. */
export function useSocketEvent(event, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribe(event, (...args) => ref.current(...args)), [event]);
}

/** Hook : état de la connexion temps réel. */
export function useSocketStatus() {
  return useSyncExternalStore(
    (cb) => {
      statusListeners.add(cb);
      return () => statusListeners.delete(cb);
    },
    () => status,
  );
}
