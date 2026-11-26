import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Field } from '../components/ui/index.jsx';
import { errorMessage } from '../api/client.js';
import { useAuthStore } from '../stores/authStore.js';

export default function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const register = useAuthStore((s) => s.register);
  const [form, setForm] = useState({
    displayName: '', username: '', email: '', phone: '', password: '', city: '', role: 'buyer',
  });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const payload = { ...form, city: form.city.trim() || undefined, phone: form.phone.trim() || undefined };
      await register(payload);
      navigate(form.role === 'creator_merchant' ? '/publish' : location.state?.from ?? '/', { replace: true });
    } catch (err) {
      const fields = err?.response?.data?.error?.details?.fields;
      setError(fields ? `Déjà utilisé : ${fields.map((f) => ({ username: 'nom d’utilisateur', email: 'e-mail', phone: 'téléphone' }[f])).join(', ')}` : errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="app auth">
      <div className="auth__brand">
        <img src="/icon.svg" alt="" />
        <h1>Créer un compte</h1>
        <p>Gratuit, en 30 secondes.</p>
      </div>
      <form className="form" onSubmit={submit}>
        <div className="tabs" role="radiogroup" aria-label="Type de compte">
          <button type="button" role="radio" aria-checked={form.role === 'buyer'} aria-selected={form.role === 'buyer'} onClick={() => setForm({ ...form, role: 'buyer' })}>J’achète</button>
          <button type="button" role="radio" aria-checked={form.role === 'creator_merchant'} aria-selected={form.role === 'creator_merchant'} onClick={() => setForm({ ...form, role: 'creator_merchant' })}>Je vends</button>
        </div>
        <Field label={form.role === 'buyer' ? 'Votre nom' : 'Nom de la boutique'}>
          <input className="input" value={form.displayName} onChange={set('displayName')} maxLength={60} required />
        </Field>
        <Field label="Nom d’utilisateur" hint="Lettres, chiffres, « _ » ou « . »">
          <input className="input" value={form.username} onChange={set('username')} pattern="[a-zA-Z0-9_.]{3,30}" autoCapitalize="none" required />
        </Field>
        <Field label="E-mail">
          <input className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} required />
        </Field>
        <div className="form-row">
          <Field label="Téléphone (facultatif)">
            <input className="input" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} placeholder="+225…" />
          </Field>
          <Field label="Ville">
            <input className="input" value={form.city} onChange={set('city')} maxLength={80} />
          </Field>
        </div>
        <Field label="Mot de passe" hint="8 caractères minimum">
          <input className="input" type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={set('password')} required />
        </Field>
        {error && <p className="alert" role="alert">{error}</p>}
        <Button type="submit" block loading={loading}>Créer mon compte</Button>
      </form>
      <p className="auth__switch">Déjà inscrit ? <Link to="/login" state={location.state}>Se connecter</Link></p>
    </main>
  );
}
