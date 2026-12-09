// Historique des missions (prestataire) — tableau professionnel : références,
// client, lieu, montants, statut et période correctement alignés.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, ClipboardList, Search } from 'lucide-react';
import { ApiError } from '../../api/client';
import { missionsApi, type MissionDetail } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { ProviderActivityHistoryPage } from '../prestataire/ProviderActivityHistoryPage';
import { Alert, Badge, Empty, PageHeader, Spinner } from '../../components/ui';
import { formatDate, formatFcfa, statusLabel } from '../../common/format';
import './provider-history.css';

type Period = 'all' | 'active' | 'done' | 'cancelled';

const ACTIVE: string[] = [
  'draft_order', 'order_sent', 'accepted', 'deposit_pending', 'in_progress',
  'on_hold', 'evidence_submitted', 'awaiting_client_confirmation',
];

const PERIODS: { value: Period; label: string }[] = [
  { value: 'all', label: 'Toutes' },
  { value: 'active', label: 'En cours' },
  { value: 'done', label: 'Terminées' },
  { value: 'cancelled', label: 'Annulées' },
];

function clientName(m: MissionDetail): string {
  const name = [m.clientFirstName, m.clientLastName].filter(Boolean).join(' ').trim();
  return name || 'Client ALL BUSINESS';
}

function periodOf(m: MissionDetail): string {
  if (m.startDate && m.endDate) return `${formatDate(m.startDate)} → ${formatDate(m.endDate)}`;
  if (m.startDate) return `Depuis le ${formatDate(m.startDate)}`;
  if (m.endDate) return `Jusqu'au ${formatDate(m.endDate)}`;
  return '—';
}

export function ProviderMissionsHistoryPage() {
  const { roles } = useAuth();
  const [items, setItems] = useState<MissionDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await missionsApi.list();
      setItems(Array.isArray(res) ? res : res.items);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Historique indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items
      .filter((m) => {
        if (period === 'active') return ACTIVE.includes(m.status);
        if (period === 'done') return m.status === 'completed' || m.status === 'closed';
        if (period === 'cancelled') return m.status === 'cancelled' || m.status === 'refused';
        return true;
      })
      .filter((m) => {
        if (!needle) return true;
        const haystack = [
          m.publicId, m.title, m.requestReference, m.location, clientName(m),
        ].filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(needle);
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [items, period, query]);

  const totals = useMemo(() => {
    const sum = items.reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
    return { count: items.length, sum };
  }, [items]);

  if (roles.includes('provider')) return <ProviderActivityHistoryPage />;

  return (
    <>
      <PageHeader
        title="Historique des missions"
        subtitle="Toutes les missions qui vous ont été confiées, avec leur statut, leur montant et leur période d’exécution."
      />

      {error ? <Alert kind="error">{error}</Alert> : null}

      <section className="ph-summary" aria-label="Synthèse de l’historique">
        <div className="ph-summary__item">
          <span className="ph-summary__icon"><ClipboardList size={17} /></span>
          <div>
            <strong>{totals.count}</strong>
            <small>mission(s) au total</small>
          </div>
        </div>
        <div className="ph-summary__item">
          <span className="ph-summary__icon"><CalendarDays size={17} /></span>
          <div>
            <strong>{items.filter((m) => ACTIVE.includes(m.status)).length}</strong>
            <small>mission(s) en cours</small>
          </div>
        </div>
        <div className="ph-summary__item">
          <span className="ph-summary__icon"><ArrowUpRight size={17} /></span>
          <div>
            <strong>{formatFcfa(totals.sum)}</strong>
            <small>montant cumulé</small>
          </div>
        </div>
      </section>

      <section className="ph-toolbar" aria-label="Filtres de l’historique">
        <div className="ph-tabs" role="tablist">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              role="tab"
              aria-selected={period === p.value}
              className={`ph-tab${period === p.value ? ' is-active' : ''}`}
              onClick={() => setPeriod(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <label className="ph-search">
          <Search size={15} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Référence, objet, client, lieu…"
            aria-label="Rechercher une mission"
          />
        </label>
        <span className="ph-count">{filtered.length} résultat{filtered.length > 1 ? 's' : ''}</span>
      </section>

      {loading ? <Spinner label="Chargement de votre historique…" /> : null}

      {!loading && filtered.length === 0 ? (
        <Empty>Aucune mission ne correspond à votre recherche.</Empty>
      ) : null}

      {!loading && filtered.length > 0 ? (
        <div className="ph-table-wrap">
          <table className="ph-table">
            <thead>
              <tr>
                <th scope="col">Référence</th>
                <th scope="col">Mission</th>
                <th scope="col">Client</th>
                <th scope="col">Lieu</th>
                <th scope="col" className="ph-num">Montant</th>
                <th scope="col">Statut</th>
                <th scope="col">Période</th>
                <th scope="col" className="ph-actions-head">Détail</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => (
                <tr key={m.publicId}>
                  <td><span className="mono ph-ref">{m.publicId}</span></td>
                  <td>
                    <strong className="ph-title">{m.title || 'Prestation'}</strong>
                    <small className="ph-sub">
                      {m.requestReference ? `Demande ${m.requestReference}` : 'Mission directe'}
                    </small>
                  </td>
                  <td>{clientName(m)}</td>
                  <td>{m.location || '—'}</td>
                  <td className="ph-num"><span className="money">{formatFcfa(m.amount)}</span></td>
                  <td><Badge status={m.status} label={statusLabel('mission', m.status)} /></td>
                  <td className="ph-period">{periodOf(m)}</td>
                  <td className="ph-actions">
                    <Link to={`/missions/${m.publicId}`} className="ph-open" title="Ouvrir la mission">
                      Ouvrir <ArrowUpRight size={13} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}
