import { Link } from 'react-router-dom';
import { Button, EmptyState } from '../components/ui/index.jsx';

export default function NotFoundPage() {
  return (
    <main className="page">
      <EmptyState icon="compass" title="Page introuvable" action={<Link to="/"><Button>Retour au fil</Button></Link>}>
        Ce lien n’existe pas ou plus.
      </EmptyState>
    </main>
  );
}
