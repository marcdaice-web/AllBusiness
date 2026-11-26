// Tous les produits d'un vendeur (5.1) : liste, recherche, filtres.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../components/ui';

export function VendeurProducts() {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'all' | 'published' | 'draft' | 'rejected'>('all');

  return (
    <div className="page card">
      <div className="page__head">
        <h1>Mes publications</h1>
        <p className="page__sub">Grez vos produits publis auprs des clients.</p>
      </div>

      <div className="grid-form">
        <div>
          <label htmlFor="seller-q">Rechercher un produit</label>
          <input
            id="seller-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nom, dpot ..."
          />
        </div>

        <div className="field-group">
          <div className="field-group__title">Filtres</div>
          <div className="field-group__row">
            {(['all', 'published', 'draft', 'rejected'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`btn btn--${t === tab ? 'primary' : 'secondary'} btn--sm`}
                onClick={() => setTab(t)}
              >
                {t === 'all' ? 'Tout' : t === 'published' ? 'APPROUVÉES' : t === 'draft' ? 'Brouillons' : 'Rejetes'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Produit</th>
                <th>Prix (FCFA)</th>
                <th>Statut</th>
                <th>Dépôt le</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {['Produit 1', 'Produit 2', 'Produit 3'].map((name, i) => (
                <tr key={i}>
                  <td style={{ fontWeight: 700 }}>{name}</td>
                  <td className="money">{12000 + i * 1000}</td>
                  <td>
                    <Badge status={i % 2 === 0 ? 'success' : 'warning'} label={i % 2 === 0 ? 'Approuve' : 'En attente'} />
                  </td>
                  <td>{new Date(2026, 8, 20 + i).toLocaleDateString('fr-FR')}</td>
                  <td className="table-actions">
                    <Link to={`/vendeur/products/${i}`}><button type="button" className="btn btn--secondary btn--sm">Modifier</button></Link>
                    <button type="button" className="btn btn--secondary btn--sm">Publier</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
