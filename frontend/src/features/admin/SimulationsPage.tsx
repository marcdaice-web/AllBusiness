// Supervision des cinq scénarios de démonstration (administrateur principal).
// Les états sont recalculés par l’API depuis les demandes, missions, messages,
// paiements, commissions, reversements et publications réels. Rafraîchissement
// automatique toutes les 10 secondes pour suivre les actions des autres acteurs.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, CheckCircle2, Circle, Clock3, KeyRound, RefreshCw, Wallet,
} from 'lucide-react';
import { simulationsApi, type SimulationOverview, type SimulationScenario } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { Alert, PageHeader, Spinner } from '../../components/ui';
import { formatDateTime, formatFcfa } from '../../common/format';

const STATE_LABEL: Record<string, string> = {
  pending: 'À démarrer',
  in_progress: 'En cours',
  completed: 'Terminé',
};

function amountOf(amounts: Record<string, unknown> | null, key: string): number | null {
  const value = amounts?.[key];
  return typeof value === 'number' ? value : null;
}

function ScenarioCard({ scenario }: { scenario: SimulationScenario }) {
  const amounts = scenario.amounts;
  const missionAmount = amountOf(amounts, 'missionAmount');
  const commissionRate = amountOf(amounts, 'commissionRatePct');
  const commissionAmount = amountOf(amounts, 'commissionAmount');
  const providerNet = amountOf(amounts, 'providerNet');
  const clientPaid = amountOf(amounts, 'clientPaid');
  const providerPaid = amountOf(amounts, 'providerPaid');
  const publicationPrice = amountOf(amounts, 'publicationPrice');

  return (
    <article className="card" style={{ margin: 0, padding: 0, overflow: 'hidden' }}>
      <header style={{
        padding: '18px 20px', display: 'flex', gap: 14, alignItems: 'flex-start',
        background: 'linear-gradient(120deg, var(--primary) 0%, #2563eb 100%)', color: '#fff',
      }}>
        <span style={{
          width: 38, height: 38, borderRadius: 12, background: 'rgba(255,255,255,.18)',
          display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 15, flex: 'none',
        }}>
          {scenario.number}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 10.5, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#bfdbfe', fontWeight: 700 }}>
            Scénario {scenario.number} · {STATE_LABEL[scenario.state] ?? scenario.state}
          </div>
          <h2 style={{ margin: '4px 0 0', fontSize: 16.5, color: '#fff' }}>{scenario.title}</h2>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#dbeafe' }}>{scenario.objective}</p>
        </div>
        <div style={{ textAlign: 'right', flex: 'none' }}>
          <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1 }}>{scenario.progress}%</div>
          <div style={{ fontSize: 10.5, color: '#dbeafe', marginTop: 4 }}>avancement</div>
        </div>
      </header>

      <div style={{ height: 6, background: 'var(--line)' }}>
        <div style={{
          height: '100%', width: `${scenario.progress}%`,
          background: scenario.state === 'completed' ? '#10b981' : '#2563eb',
          transition: 'width .4s ease',
        }} />
      </div>

      <div style={{ padding: '16px 20px 20px' }}>
        <div style={{
          display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center',
          padding: '9px 11px', borderRadius: 10, background: 'var(--surface2)', marginBottom: 14,
        }}>
          <KeyRound size={14} color="var(--muted)" />
          <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>Compte à utiliser :</span>
          <strong style={{ fontSize: 12.5 }}>{scenario.actor.email}</strong>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>/ {scenario.actor.password}</span>
          <span style={{ fontSize: 11.5, color: 'var(--primary)', marginLeft: 'auto' }}>{scenario.actor.label}</span>
        </div>

        <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 9 }}>
          {scenario.steps.map((step) => (
            <li key={step.label} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <span style={{ flex: 'none', marginTop: 1 }}>
                {step.done
                  ? <CheckCircle2 size={16} color="#10b981" />
                  : <Circle size={16} color="var(--line)" />}
              </span>
              <div>
                <div style={{ fontSize: 13, fontWeight: step.done ? 650 : 550, color: step.done ? 'var(--text)' : 'var(--muted)' }}>
                  {step.label}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{step.detail}</div>
              </div>
            </li>
          ))}
        </ol>

        {scenario.nextStep ? (
          <div style={{
            marginTop: 13, padding: '9px 11px', borderRadius: 10,
            border: '1px dashed var(--line)', display: 'flex', gap: 8, alignItems: 'center',
            fontSize: 12, color: 'var(--text)',
          }}>
            <Clock3 size={14} color="#d97706" />
            <span>Prochaine étape : <strong>{scenario.nextStep}</strong></span>
          </div>
        ) : null}

        {scenario.records.length > 0 ? (
          <div style={{ marginTop: 14, display: 'grid', gap: 6 }}>
            {scenario.records.map((record) => (
              <div key={`${record.label}-${record.value}`} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
                <span style={{ color: 'var(--muted)', minWidth: 105 }}>{record.label}</span>
                {record.href ? (
                  <Link to={record.href} style={{ color: 'var(--primary)', fontWeight: 650, textDecoration: 'none' }}>
                    {record.value} <ArrowRight size={12} />
                  </Link>
                ) : (
                  <span>{record.value}</span>
                )}
                {record.status ? (
                  <span style={{
                    marginLeft: 'auto', padding: '2px 7px', borderRadius: 999,
                    background: 'var(--primary-soft)', color: 'var(--primary)', fontSize: 10.5, fontWeight: 700,
                  }}>
                    {record.status}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {/* Répartition financière (scénarios 3 et 4) */}
        {missionAmount !== null ? (
          <div style={{
            marginTop: 14, padding: 12, borderRadius: 12, border: '1px solid var(--line)',
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10,
          }}>
            <div>
              <div style={{ fontSize: 10.5, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.08em' }}>Montant client</div>
              <strong style={{ fontSize: 14.5 }}>{formatFcfa(missionAmount)}</strong>
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.08em' }}>Commission</div>
              <strong style={{ fontSize: 14.5, color: '#d97706' }}>
                {commissionAmount !== null ? formatFcfa(commissionAmount) : '—'}
                {commissionRate !== null ? ` (${commissionRate} %)` : ''}
              </strong>
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.08em' }}>Net prestataire</div>
              <strong style={{ fontSize: 14.5, color: '#10b981' }}>
                {providerNet !== null ? formatFcfa(providerNet) : '—'}
              </strong>
            </div>
            {clientPaid !== null ? (
              <div>
                <div style={{ fontSize: 10.5, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.08em' }}>Encaissé</div>
                <strong style={{ fontSize: 14.5 }}>{formatFcfa(clientPaid)}</strong>
              </div>
            ) : null}
            {providerPaid !== null && providerPaid > 0 ? (
              <div>
                <div style={{ fontSize: 10.5, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.08em' }}>Reversé</div>
                <strong style={{ fontSize: 14.5 }}>{formatFcfa(providerPaid)}</strong>
              </div>
            ) : null}
          </div>
        ) : null}

        {publicationPrice !== null ? (
          <div style={{
            marginTop: 14, padding: 12, borderRadius: 12, border: '1px solid var(--line)',
            display: 'flex', alignItems: 'center', gap: 10,
          }}>
            <Wallet size={16} color="var(--primary)" />
            <span style={{ fontSize: 12.5 }}>Prix de l’annonce : <strong>{formatFcfa(publicationPrice)}</strong></span>
          </div>
        ) : null}
      </div>
    </article>
  );
}

export function SimulationsPage() {
  const [overview, setOverview] = useState<SimulationOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      setOverview(await simulationsApi.list());
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Le suivi des scénarios est indisponible.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(true), 10000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (loading) return <Spinner label="Chargement des scénarios…" />;

  return (
    <>
      <PageHeader
        title="Scénarios de simulation"
        subtitle="Suivez en temps réel les cinq parcours de démonstration : chaque étape est recalculée depuis la base, y compris les actions réalisées par les autres acteurs."
      >
        <button type="button" className="btn btn--secondary" onClick={() => void load(true)} disabled={refreshing}>
          <RefreshCw size={15} /> {refreshing ? 'Actualisation…' : 'Actualiser'}
        </button>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}

      {overview ? (
        <>
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14, marginBottom: 18,
          }}>
            <div className="card" style={{ margin: 0 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.1em', color: 'var(--muted)' }}>Avancement global</div>
              <div style={{ fontSize: 28, fontWeight: 800 }}>{overview.globalProgress}%</div>
              <div style={{ height: 6, background: 'var(--line)', borderRadius: 99, marginTop: 8 }}>
                <div style={{ width: `${overview.globalProgress}%`, height: '100%', background: '#2563eb', borderRadius: 99 }} />
              </div>
            </div>
            <div className="card" style={{ margin: 0 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.1em', color: 'var(--muted)' }}>Scénarios terminés</div>
              <div style={{ fontSize: 28, fontWeight: 800 }}>{overview.completedScenarios} / 5</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>
                Les autres progressent au fil des actions des acteurs.
              </div>
            </div>
            <div className="card" style={{ margin: 0 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.1em', color: 'var(--muted)' }}>Dernière lecture</div>
              <div style={{ fontSize: 15, fontWeight: 700, marginTop: 6 }}>{formatDateTime(overview.generatedAt)}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>
                Actualisation automatique toutes les 10 secondes.
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
            {overview.scenarios.map((scenario) => (
              <ScenarioCard key={scenario.key} scenario={scenario} />
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
