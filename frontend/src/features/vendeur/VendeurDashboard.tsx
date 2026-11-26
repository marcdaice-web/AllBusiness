// Tableau de bord du vendeur (5.1) -- compatibilité rôle `vendeur`.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { productsApi, type ProductItem } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, PageHeader, Spinner } from '../../components/ui';
import { formatFcfa } from '../../common/format';

export function VendeurDashboard() {
  const { user } = useAuth();
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await productsApi.mine();
      setProducts(Array.isArray(res) ? res : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Tableau de bord indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (user?.accountType !== 'vendeur') {
    return (
      <div className="page card">
        <PageHeader title="Tableau de bord du vendeur" subtitle="Accès réservé aux comptes vendeur." />
        <p className="page__note">
          Pour voir vos statistiques, connectez-vous avec le compte <strong>vendeur</strong>.
        </p>
      </div>
    );
  }

  const published = products.filter((p) => p.status === 'published').length;
  const pending = products.filter((p) => p.status === 'pending_review').length;
  const rejected = products.filter((p) => p.status === 'rejected').length;
  const revenue = products
    .filter((p) => p.status === 'published')
    .reduce((s, p) => s + (p.promoPriceFcfa ?? p.priceFcfa), 0);

  return (
    <div className="page card tidy">
      <PageHeader
        title="Tableau de bord du vendeur"
        subtitle="Activité, publications et zones de vente en un endroit."
      />

      {error ? <Alert kind="error">{error}</Alert> : null}

      {loading ? (
        <Spinner label="Chargement de votre activité…" />
      ) : (
        <>
          <div className="stat-grid">
            <Link to="/vendeur/products" className="stat">
              <span className="stat__value">{products.length}</span>
              <span className="stat__label">Publications</span>
            </Link>
            <Link to="/vendeur/products" className="stat">
              <span className="stat__value">{published}</span>
              <span className="stat__label">Approuvées</span>
            </Link>
            <Link to="/vendeur/products" className="stat">
              <span className="stat__value">{pending}</span>
              <span className="stat__label">En attente</span>
            </Link>
            <Link to="/vendeur/products" className="stat">
              <span className="stat__value">{rejected}</span>
              <span className="stat__label">Rejetées</span>
            </Link>
          </div>

          <section className="panel">
            <h2 className="panel__title">Valeur de votre catalogue publié</h2>
            <p className="page__note">
              Montant total des prix affichés (promotion comprise le cas échéant) :{' '}
              <strong>{formatFcfa(revenue)} FCFA</strong>.
            </p>
          </section>

          <section className="panel">
            <h2 className="panel__title">Prochaines étapes</h2>
            <div className="panel__grid">
              <a href="/vendeur/products" className="panel__card">
                <strong>Ajouter une publication</strong>
                <p>Déposez vos premiers produits pour les clients.</p>
              </a>
              <a href="/vendeur/profile" className="panel__card">
                <strong>Vérifier votre profil</strong>
                <p>Identité, zones de vente, informations commerciales.</p>
              </a>
              <a href="/vendeur/zones" className="panel__card">
                <strong>Gérer vos zones</strong>
                <p>Définissez où clients et livraisons vous trouvent.</p>
              </a>
              <a href="/publicites" className="panel__card">
                <strong>Espace promotion</strong>
                <p>Faites-vous voir à la vitrine ALL BUSINESS.</p>
              </a>
            </div>
          </section>

          {products.length > 0 ? (
            <section className="panel">
              <h2 className="panel__title">Dernières publications</h2>
              <ul className="plain-list">
                {products.slice(0, 5).map((p) => (
                  <li key={p.publicId}>
                    <strong>{p.name}</strong>{' '}
                    <span className="card-note">
                      — {formatFcfa(p.promoPriceFcfa ?? p.priceFcfa)} FCFA ·{' '}
                      {p.status === 'published'
                        ? 'approuvée'
                        : p.status === 'pending_review'
                          ? 'en attente'
                          : p.status === 'rejected'
                            ? 'rejetée'
                            : p.status}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
