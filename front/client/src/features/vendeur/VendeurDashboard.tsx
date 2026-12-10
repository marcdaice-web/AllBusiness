// Tableau de bord du vendeur (§5.1) — compatibilité rôle `vendeur`.
import { Link } from 'react-router-dom';

const stats = [
  { label: 'Publications', value: 8, href: '/vendeur/products' },
  { label: 'Zones de vente', value: 3, href: '/vendeur/zones' },
  { label: 'Avis reçus', value: 24, href: '/vendeur/reviews' },
];

export function VendeurDashboard() {
  return (
    <div className="page card">
      <div className="page__head">
        <h1>Tableau de bord du vendeur</h1>
        <p className="page__sub">Activité, publications et zones de vente en un endroit.</p>
      </div>

      <div className="stat-grid">
        {stats.map((s) => (
          <Link key={s.label} to={s.href} className="stat">
            <span className="stat__value">{s.value}</span>
            <span className="stat__label">{s.label}</span>
          </Link>
        ))}
      </div>

      <section className="panel">
        <h2 className="panel__title">Prochaines étapes</h2>
        <ul className="list">
          <li>
            <Link to="/vendeur/products" className="btn btn--primary">
              Ajouter une publication
            </Link>
          </li>
          <li>
            <Link to="/vendeur/profile" className="btn btn--ghost">
              Vérifier votre profil
            </Link>
          </li>
          <li>
            <Link to="/vendeur/zones" className="btn btn--ghost">
              Gérer vos zones de vente
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
