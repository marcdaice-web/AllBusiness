// Page publique (visiteur) — découverte : secteurs et vérification de reçus.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { catalogApi, providersApi } from '../../api/endpoints';
import { Alert, Spinner } from '../../components/ui';

interface Sector { code: string; label: string; description?: string }

export function HomePage() {
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [providers, setProviders] = useState<unknown[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [cats, provs] = await Promise.all([
          catalogApi.sectors(),
          providersApi.list().catch(() => [] as unknown[]),
        ]);
        const list = Array.isArray(cats) ? cats : [];
        setSectors(
          list.map((c) => {
            const rec = c as Record<string, unknown>;
            return {
              code: String(rec.code ?? rec.public_id ?? ''),
              label: String(rec.label ?? rec.name ?? rec.code ?? 'Secteur'),
              description: rec.description ? String(rec.description) : undefined,
            };
          }),
        );
        setProviders(Array.isArray(provs) ? provs : []);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Catalogue indisponible.');
      }
    })();
  }, []);

  return (
    <div className="public-page">
      <header className="public-hero">
        <h1>ALL BUSINESS</h1>
        <p>La plateforme de mise en relation économique — Congo-Brazzaville · FCFA</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14 }}>
          <Link to="/login"><button type="button" className="btn btn--primary">Se connecter</button></Link>
          <Link to="/register"><button type="button" className="btn btn--secondary">Créer un compte</button></Link>
          <Link to="/verification-recu"><button type="button" className="btn btn--ghost">Vérifier un reçu</button></Link>
        </div>
      </header>

      <main className="public-body">
        <section className="public-cards">
          <article>
            <h2>Demandes de services</h2>
            <p>Soumettez votre besoin ; un agent du centre d'appels l'examine et prépare la mission.</p>
          </article>
          <article>
            <h2>Missions encadrées</h2>
            <p>Ordre de mission versionné, acompte bloquant, preuves d'exécution et confirmation client.</p>
          </article>
          <article>
            <h2>Paiements tracés</h2>
            <p>MTN Mobile Money, Airtel Money, banque, caisse — reçus vérifiables publiquement.</p>
          </article>
        </section>

        <section className="public-cards">
          <h2>Secteurs du catalogue</h2>
          {error ? <Alert kind="error">{error}</Alert> : null}
          {!sectors.length ? (
            <Spinner label="Chargement des secteurs…" />
          ) : (
            <ul>
              {sectors.map((s) => (
                <li key={s.code}>
                  <strong>{s.label}</strong>{s.description ? <span> — {s.description}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer style={{ color: 'var(--c-text-muted)', fontSize: '0.85rem', marginTop: 'auto', padding: '14px 0' }}>
          {providers.length === 0 ? 'Catalogue des prestataires en préparation.' : `${providers.length} prestataires référencés.`}
          Intégrations opérateur (MTN/Airtel) : parcours manuel temporairement actif.
        </footer>
      </main>
    </div>
  );
}
