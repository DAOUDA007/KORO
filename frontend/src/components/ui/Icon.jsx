// Jeu d'icônes en SVG inline : aucune requête réseau, couleur héritée (currentColor).
const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  compass: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.2 5.8-2.1 6.3-6.3 2.1 2.1-6.3z',
  plus: 'M12 5v14M5 12h14',
  chat: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm-8 9a8 8 0 0 1 16 0',
  heart: 'M12 20.5s-7.5-4.6-9.3-9.2C1.5 8.1 3.6 4.5 7.1 4.5c2 0 3.6 1.1 4.9 2.9 1.3-1.8 2.9-2.9 4.9-2.9 3.5 0 5.6 3.6 4.4 6.8-1.8 4.6-9.3 9.2-9.3 9.2z',
  comment: 'M21 12a8.5 8.5 0 0 1-12.4 7.6L3 21l1.4-5.1A8.5 8.5 0 1 1 21 12z',
  share: 'M14 4l7 7-7 7v-4c-6 0-9 2-11 6 0-7 3-12 11-13z',
  bag: 'M5 8h14l-1 13H6zm3 0V6a4 4 0 0 1 8 0v2',
  play: 'M7 4.5v15l13-7.5z',
  send: 'M3 11.5 21 3l-8.5 18-2-7.5z',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zm-7 9a7 7 0 0 0 14 0M12 19v3',
  image: 'M4 5h16v14H4zm0 11 5-5 4 4 3-3 4 4M15 9.5a1.5 1.5 0 1 0 0-.01',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5 10 17 19 7',
  checks: 'M2 12.5 6.5 17 15 7M9 15l2 2 9-10',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2',
  alert: 'M12 3 2 20h20zM12 9v5m0 3v.01',
  pin: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  search: 'M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zm5.5 13 5 5',
  upload: 'M12 16V4m0 0-5 5m5-5 5 5M4 16v4h16v-4',
  logout: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10',
  volume: 'M4 9h4l5-4v14l-5-4H4zm12.5-.5a5 5 0 0 1 0 7',
  mute: 'M4 9h4l5-4v14l-5-4H4zm12 0 5 6m0-6-5 6',
  store: 'M4 9h16l-1-5H5zm0 0v11h16V9M9 20v-6h6v6',
  trash: 'M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13',
  stop: 'M7 7h10v10H7z',
};

const FILLED = new Set(['heart', 'play', 'send', 'stop']);

export default function Icon({ name, size = 24, filled, className = '', label, ...rest }) {
  const isFilled = filled ?? FILLED.has(name);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={isFilled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={isFilled ? 0 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`icon ${className}`}
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
