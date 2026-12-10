// Dossiers clients — vue transversale des demandes et de leur avancement.
// Le détail (documents, observations, historique, signature et transmission)
// reste dans le dossier partagé afin de ne pas dupliquer les règles métier.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardList,
  FolderOpen,
  Inbox,
  RotateCcw,
  Search,
  Send,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { missionsApi, requestsApi, type MissionDetail, type RequestItem } from '../../api/endpoints';
import { formatDate, formatDateTime, statusLabel } from '../../common/format';
import {
  AgentEmpty,
  AgentNoResult,
  AgentPageHead,
  AgentSpinner,
  AgentStat,
  ClientTypePill,
  StatusPill,
} from './agent-ui';

function clientName(r: RequestItem): string {
  return `${r.clientFirstName ?? ''} ${r.clientLastName ?? ''}`.trim() || 'Client';
}

const STATUS_OPTIONS = [
  { value: '', label: 'Tous les statuts' },
  { value: 'submitted', label: 'Soumise' },
  { value: 'in_review', label: 'En examen' },
  { value: 'assigned', label: 'Affectée' },
  { value: 'mission_created', label: 'Mission créée' },
  { value: 'closed', label: 'Fermée' },
  { value: 'cancelled', label: 'Annulée' },
];

export function DossiersClientsPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<RequestItem[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [typeInput, setTypeInput] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', type: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [requestRes, missionRes] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }),
        missionsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
      ]);
      setRows(Array.isArray(requestRes) ? requestRes : requestRes.items ?? []);
      setMissions(missionRes ? (Array.isArray(missionRes) ? missionRes : missionRes.items ?? []) : []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les dossiers sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const missionsByRequest = useMemo(() => {
    const map = new Map<string, MissionDetail[]>();
    for (const mission of missions) {
      const key = mission.requestPublicId ?? '';
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(mission);
      map.set(key, list);
    }
    return map;
  }, [missions]);

  const filtered = useMemo(() => {
    const needle = filters.search.trim().toLowerCase();
    return rows.filter((r) => {
      if (needle && !`${r.reference} ${r.title} ${clientName(r)}`.toLowerCase().includes(needle)) return false;
      if (filters.status && r.status !== filters.status) return false;
      if (filters.type === 'particular' && r.clientAccountType === 'client_company') return false;
      if (filters.type === 'company' && r.clientAccountType !== 'client_company') return false;
      return true;
    });
  }, [rows, filters]);

  const stats = useMemo(() => ({
    total: rows.length,
    withMission: rows.filter((r) => (missionsByRequest.get(r.publicId) ?? []).length > 0).length,
    pending: rows.filter((r) => ['submitted', 'in_review', 'assigned'].includes(r.status)).length,
    closed: rows.filter((r) => r.status === 'closed').length,
  }), [rows, missionsByRequest]);

  const apply = () => setFilters({ search: searchInput, status: statusInput, type: typeInput });
  const reset = () => {
    setSearchInput(''); setStatusInput(''); setTypeInput('');
    setFilters({ search: '', status: '', type: '' });
  };

  return (
    <>
      <AgentPageHead
        title="Dossiers clients"
        subtitle="Consulter les dossiers, leurs documents, observations et historique ; compléter, corriger et préparer leur transmission."
      />

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <AgentStat icon={<FolderOpen size={18} />} label="Dossiers" value={stats.total} foot="Tous les dossiers clients" />
        <AgentStat icon={<ClipboardList size={18} />} label="Avec mission" value={stats.withMission} foot="Ordre de mission créé" tone="ok" />
        <AgentStat icon={<Inbox size={18} />} label="En attente" value={stats.pending} foot="À traiter ou à transmettre" tone="warn" />
        <AgentStat icon={<Send size={18} />} label="Clôturés" value={stats.closed} foot="Dossiers terminés" />
      </div>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}

      <div className="cp-toolbar">
        <div className="cp-field cp-field--wide" style={{ marginBottom: 0 }}>
          <span>Recherche</span>
          <div className="cp-search-row">
            <div className="cp-search">
              <Search size={15} />
              <input
                className="cp-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') apply(); }}
                placeholder="Référence, client, objet…"
              />
            </div>
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={apply}>
              <Search size={15} /> Rechercher
            </button>
          </div>
        </div>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={statusInput} onChange={(e) => setStatusInput(e.target.value)}>
            {STATUS_OPTIONS.map((o) => <option key={o.value || 'all'} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Type de client</span>
          <select className="cp-select" value={typeInput} onChange={(e) => setTypeInput(e.target.value)}>
            <option value="">Tous</option>
            <option value="particular">Particulier</option>
            <option value="company">Entreprise</option>
          </select>
        </label>
        <div className="cp-toolbar__actions">
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm cp-toolbar__reset" onClick={reset}>
            <RotateCcw size={15} /> Réinitialiser
          </button>
        </div>
      </div>

      <span className="cp-hint" style={{ display: 'block', marginBottom: 10 }}>
        {filtered.length} dossier(s) affiché(s)
      </span>

      {loading ? <AgentSpinner label="Chargement des dossiers…" /> : null}
      {!loading && rows.length === 0 ? (
        <AgentEmpty title="Aucun dossier client" hint="Les dossiers créés apparaîtront ici." />
      ) : null}
      {!loading && rows.length > 0 && filtered.length === 0 ? <AgentNoResult /> : null}

      {!loading && filtered.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Client</th>
                <th>Type</th>
                <th>Secteur</th>
                <th>Missions</th>
                <th>Dernière activité</th>
                <th>Statut</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const linked = missionsByRequest.get(r.publicId) ?? [];
                return (
                  <tr key={r.publicId}>
                    <td className="is-ref">{r.reference}</td>
                    <td className="is-strong">{clientName(r)}</td>
                    <td><ClientTypePill type={r.clientAccountType} /></td>
                    <td className="is-muted">{r.categoryName ?? '—'}</td>
                    <td className="is-muted">{linked.length > 0 ? `${linked.length} mission(s)` : 'Aucune'}</td>
                    <td className="is-muted">{formatDateTime(r.updatedAt ?? r.createdAt)}</td>
                    <td><StatusPill status={r.status} label={statusLabel('request', r.status)} /></td>
                    <td className="agent-actions">
                      <button
                        type="button"
                        className="cp-btn cp-btn--secondary cp-btn--sm"
                        onClick={() => navigate(`/espace-agent/dossiers-clients/${r.publicId}`, { state: { backTo: '/espace-agent/dossiers-clients', backLabel: 'Retour aux dossiers' } })}
                      >
                        Ouvrir <ArrowRight size={14} />
                      </button>
                      <button
                        type="button"
                        className="cp-btn cp-btn--primary cp-btn--sm"
                        onClick={() => navigate(`/espace-agent/dossiers-clients/${r.publicId}`, { state: { backTo: '/espace-agent/dossiers-clients', backLabel: 'Retour aux dossiers' } })}
                      >
                        <Send size={14} /> Préparer
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <p className="cp-hint" style={{ marginTop: 12 }}>
        Les documents, observations internes et l’historique complet sont accessibles dans le dossier.
        La préparation de transmission s’effectue avec la signature électronique de l’agent.
      </p>
    </>
  );
}
