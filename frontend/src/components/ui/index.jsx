import { useEffect } from 'react';
import { useUiStore } from '../../stores/uiStore.js';
import Icon from './Icon.jsx';

export { Icon };

export function Button({ variant = 'primary', size = 'md', block, loading, children, className = '', ...rest }) {
  return (
    <button
      type="button"
      className={`btn btn--${variant} btn--${size} ${block ? 'btn--block' : ''} ${className}`}
      disabled={loading || rest.disabled}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={18} /> : children}
    </button>
  );
}

export function Spinner({ size = 24, label = 'Chargement' }) {
  return <span className="spinner" style={{ width: size, height: size }} role="status" aria-label={label} />;
}

export function Avatar({ user, size = 40, online }) {
  const name = user?.displayName ?? user?.profile?.displayName ?? user?.username ?? '?';
  const src = user?.avatarUrl ?? user?.profile?.avatarUrl;
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {src ? <img src={src} alt="" loading="lazy" /> : <span>{initials}</span>}
      {online !== undefined && <span className={`avatar__dot ${online ? 'is-online' : ''}`} aria-label={online ? 'En ligne' : 'Hors ligne'} />}
    </span>
  );
}

export function Field({ label, error, hint, children }) {
  return (
    <label className={`field ${error ? 'field--error' : ''}`}>
      <span className="field__label">{label}</span>
      {children}
      {error ? <span className="field__error">{error}</span> : hint ? <span className="field__hint">{hint}</span> : null}
    </label>
  );
}

export function EmptyState({ icon = 'compass', title, children, action }) {
  return (
    <div className="empty">
      <Icon name={icon} size={40} />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Chip({ active, children, ...rest }) {
  return (
    <button type="button" className={`chip ${active ? 'chip--active' : ''}`} aria-pressed={active} {...rest}>
      {children}
    </button>
  );
}

/** Tiroir bas plein largeur. Fermeture : bouton, fond, touche Échap. */
export function BottomSheet({ open, onClose, title, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="sheet__backdrop" aria-label="Fermer" onClick={onClose} />
      <div className="sheet__panel">
        <div className="sheet__handle" />
        <header className="sheet__header">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <Icon name="close" />
          </button>
        </header>
        <div className="sheet__body">{children}</div>
        {footer && <footer className="sheet__footer">{footer}</footer>}
      </div>
    </div>
  );
}

export function Toasts() {
  const toasts = useUiStore((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.tone}`}>{t.message}</div>
      ))}
    </div>
  );
}

export function StatusBadge({ status, label }) {
  return <span className={`status status--${status}`}>{label}</span>;
}
