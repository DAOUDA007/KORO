// Adaptation au réseau mobile via la Network Information API (Chrome Android).
// Sur les navigateurs qui ne l'exposent pas, on suppose une 4G moyenne.

export function getNetworkProfile() {
  const c = navigator.connection ?? navigator.mozConnection ?? navigator.webkitConnection;
  const effectiveType = c?.effectiveType ?? '4g';
  const saveData = Boolean(c?.saveData);
  return { effectiveType, saveData, downlink: c?.downlink ?? null };
}

/** Hauteur vidéo cible : null = pas de lecture auto (poster seul, lecture au toucher). */
export function targetHeight({ effectiveType, saveData }) {
  if (effectiveType === 'slow-2g' || effectiveType === '2g') return null;
  if (saveData || effectiveType === '3g') return 360;
  return 720;
}

/**
 * Choisit la meilleure variante <= cible (ou la plus petite si aucune ne
 * convient). `sources` : [{ height, url }].
 */
export function pickSource(video, profile = getNetworkProfile()) {
  const sources = video.sources?.length ? video.sources : [{ height: 720, url: video.videoUrl }];
  const target = targetHeight(profile) ?? 240;
  const sorted = [...sources].sort((a, b) => a.height - b.height);
  const fitting = sorted.filter((s) => s.height <= target);
  return (fitting.at(-1) ?? sorted[0]).url;
}

export function canAutoplay(profile = getNetworkProfile()) {
  return targetHeight(profile) !== null;
}

export function onNetworkChange(fn) {
  const c = navigator.connection;
  window.addEventListener('online', fn);
  window.addEventListener('offline', fn);
  c?.addEventListener?.('change', fn);
  return () => {
    window.removeEventListener('online', fn);
    window.removeEventListener('offline', fn);
    c?.removeEventListener?.('change', fn);
  };
}

/** UUID v4 même hors contexte sécurisé (http://192.168.x.x sur téléphone). */
export function uuid() {
  if (globalThis.crypto?.randomUUID && globalThis.isSecureContext) return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
