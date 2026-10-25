// Tableau de bord — les indicateurs sont CALCULÉS côté serveur (R9), jamais saisis.
import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { dashboardApi, type FinancialDashboard, type OperationalDashboard } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, Spinner, Badge } from '../../components/ui';
import { statusLabel } from '../../common/format';
import { formatFcfa } from '../../common/format';

export function DashboardPage() {
  const { permissions } = useAuth();
  const canOperational = permissions.includes('dashboard.operational');
  const canFinancial = permissions.includes('dashboard.financial');

  const [ops, setOps] = useState<OperationalDashboard | null>(null);
  const [fin, setFin] = useState<FinancialDashboard | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [opsRes, finRes] = await Promise.all([
          canOperational ? dashboardApi.operational() : Promise.resolve(null),
          canFinancial ? dashboardApi.financial() : Promise.resolve(null),
        ]);
        setOps(opsRes);
        setFin(finRes);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Tableaux de bord indisponibles.');
      } finally {
        setLoading(false);
      }
    })();
  }, [canOperational, canFinancial]);

  if (loading) return <Spinner label="Chargement des indicateurs…" />;
  if (error) return <div className="alert alert--error">{error}</div>;
  if (!ops && !fin) {
    return <div className="alert alert--info">Votre rôle n'accède à aucun tableau de bord.</div>;
  }

  return (
    <>
      <PageHeader title="Tableau de bord" subtitle="Indicateurs calculés depuis les données sources (R9)." />
      <div className="dash-grid">
        {ops ? (
          <section className="card dash-card">
            <h2>Opératif</h2>
            <ul className="kv-list">
              {Object.entries(ops.missionsByStatus ?? {}).map(([st, n]) => (
                <li key={st}>
                  <span><Badge status={st} label={statusLabel('mission', st)} /></span>
                  <strong className="money">{n}</strong>
                </li>
              ))}
            </ul>
            <p className="card-note">Réclamations ouvertes : <strong>{ops.openTickets ?? 0}</strong></p>
          </section>
        ) : null}

        {fin ? (
          <section className="card dash-card">
            <h2>Financier</h2>
            <ul className="kv-list">
              <li><span>Volume des transactions confirmées</span><strong className="money">{formatFcfa(fin.volumeTransactions)}</strong></li>
              <li><span>Commissions acquises</span><strong className="money">{formatFcfa(fin.commissionsTotal)}</strong></li>
              <li><span>Reversements aux prestataires</span><strong className="money">{formatFcfa(fin.payoutsTotal ?? 0)}</strong></li>
              <li><span>Validations en attente</span><strong>[{fin.pendingValidations ?? 0}]</strong></li>
            </ul>
            <h3>Trésorerie</h3>
            <ul className="kv-list">
              {fin.treasuryBalances.map((a) => (
                <li key={a.code}><span>{a.name} ({a.code})</span><strong className="money">{formatFcfa(a.balance)}</strong></li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  );
}
