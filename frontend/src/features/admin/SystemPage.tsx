// état technique (4.14 -- administrateur informatique) : santé des services, environnement,
// sauvegardes et Accès aux journaux. Lecture seule : aucune donnée secrte n'est exposée.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, PageHeader, Spinner } from '../../components/ui';
import { formatDateTime } from '../../common/format';

interface HealthPayload {
  service: string;
  status: 'ok' | 'degraded' | string;
  database: 'up' | 'down' | string;
  databaseName?: string;
  environment?: string;
  timestamp?: string;
}

export function SystemPage() {
  const { can } = useAuth();
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setHealth(await apiRequest<HealthPayload>('/health'));
      setError('');
    } catch (err) {
      setHealth(null);
      setError(err instanceof ApiError ? err.message : 'Service de santé injoignable.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <Spinner label="Contrle des services..." />;

  return (
    <>
      <PageHeader
        title="état technique"
        subtitle="Disponibilit des services, environnement et exploitation (4.14)."
      >
        <Button variant="secondary" onClick={() => void load()}>Actualiser</Button>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}

      <section className="card">
        <h2>Services</h2>
        <ul className="kv-list">
          <li>
            <span>API</span>
            <strong>
              <Badge status={health?.status === 'ok' ? 'confirmed' : 'rejected'} label={health?.status ?? 'inconnu'} />
            </strong>
          </li>
          <li>
            <span>Base de données</span>
            <strong>
              <Badge status={health?.database === 'up' ? 'confirmed' : 'rejected'} label={health?.database ?? 'inconnu'} />
              {health?.databaseName ? ` -- ${health.databaseName}` : ''}
            </strong>
          </li>
          <li><span>Service</span><strong>{health?.service ?? '--'}</strong></li>
          <li><span>Environnement</span><strong>{health?.environment ?? '--'}</strong></li>
          <li>
            <span>Contrle effectué le</span>
            <strong>{health?.timestamp ? formatDateTime(health.timestamp) : '--'}</strong>
          </li>
        </ul>
        <p className="card-note">
          état lu depuis <span className="mono">GET /api/v1/health</span> -- aucun secret n'est exposé ici (4.14).
        </p>
      </section>

      <section className="card">
        <h2>Exploitation</h2>
        <ul className="kv-list">
          <li>
            <span>Sauvegardes (4.14)</span>
            <strong>Commande <span className="mono">npm run backup</span> (dump MySQL)</strong>
          </li>
          <li>
            <span>Paramètres d'exploitation</span>
            <strong>{can('settings.manage') ? <Link to="/parametres">Ouvrir les paramètres</Link> : '--'}</strong>
          </li>
          <li>
            <span>Journaux d'activit</span>
            <strong>{can('audit.view') ? <Link to="/audit">Ouvrir le journal d'audit</Link> : '--'}</strong>
          </li>
          <li>
            <span>Comptes internes</span>
            <strong>{can('users.manage') ? <Link to="/utilisateur">Grer les comptes</Link> : '--'}</strong>
          </li>
        </ul>
        <p className="card-note">
          Les Accès techniques ne donnent aucun droit de validation financière ; les secrets et les
          pièces KYC restent protégés (4.14).
        </p>
      </section>
    </>
  );
}
