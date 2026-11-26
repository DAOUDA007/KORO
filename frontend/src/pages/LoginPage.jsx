import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Field } from '../components/ui/index.jsx';
import { errorMessage } from '../api/client.js';
import { useAuthStore } from '../stores/authStore.js';

// Comptes créés par `npm run seed` (affichés uniquement en développement)
const DEMO = [
  ['aya@koro.local', 'Acheteuse'],
  ['awa@koro.local', 'Vendeuse mode'],
  ['moussa@koro.local', 'Restaurant'],
];

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useAuthStore((s) => s.login);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const from = location.state?.from ?? '/';

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(identifier.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Connexion impossible'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="app auth">
      <div className="auth__brand">
        <img src="/icon.svg" alt="" />
        <h1>Connexion</h1>
        <p>Découvrez, discutez, commandez.</p>
      </div>
      <form className="form" onSubmit={submit}>
        <Field label="E-mail ou nom d’utilisateur">
          <input className="input" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
        </Field>
        <Field label="Mot de passe">
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        {error && <p className="alert" role="alert">{error}</p>}
        <Button type="submit" block loading={loading}>Se connecter</Button>
      </form>
      <p className="auth__switch">
        Pas encore de compte ? <Link to="/register" state={location.state}>Créer un compte</Link>
      </p>
      <p className="auth__switch"><Link to="/">Continuer sans compte</Link></p>

      {import.meta.env.DEV && (
        <div className="demo-accounts">
          Comptes de démo (mot de passe <code>Password123!</code>) :
          <div>
            {DEMO.map(([email, label]) => (
              <Button key={email} size="sm" variant="secondary" onClick={() => { setIdentifier(email); setPassword('Password123!'); }}>
                {label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
