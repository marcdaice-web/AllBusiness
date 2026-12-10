// Suivi des dossiers — vision transversale des demandes après réception.
// L'agent suit l'avancement, filtre par statut/type et ouvre le dossier
// pour ajouter une note ou répondre au client (actions dans le détail).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ClipboardList, Clock, RotateCcw, Search, Send } from 'lucide-react';
import { ApiError } from '../../api/client';
import { requestsApi, type RequestItem } from '../../api/endpoints';
import { formatDate, formatDateTime, statusLabel } from '../../common/format';
import {
  AgentEmpty,
  AgentNoResult,
  AgentPageHead,
  AgentSpinner,
  AgentStat,
  ClientTypePill,
  StatusPill,
  REQUEST_STATUS_OPTIONS,
} from './agent-ui';

function clientName(r: RequestItem): string {
  return `${r.clientFirstName ?? ''} ${r.clientLastName ?? ''}`.trim() || 'Client';
}

export function SuiviDossiersPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<RequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [typeInput, setTypeInput] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', type: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // L'API plafonne pageSize à 100 : au-delà, la requête est refusée (422).
      const res = await requestsApi.list({ page: 1, pageSize: 100 });
      setRows(Array.isArray(res) ? res : res.items ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les dossiers sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const needle = filters.search.trim().toLowerCase();
    return rows.filter((r) => {
      if (needle && !`${r.reference} ${r.title} ${clientName(r)}`.toLowerCase().includes(needle)) return false;
      if (filters.status && r.status !== filters.status) return false;
      if (filters.type === 'company' && r.clientAccountType !== 'client_company') return false;
      if (filters.type === 'particular' && r.clientAccountType === 'client_company') return false;
      return true;
    });
  }, [rows, filters]);

  const stats = useMemo(() => ({
    total: rows.length,
    inProgress: rows.filter((r) => r.status === 'assigned' || r.status === 'in_review').length,
    missions: rows.filter((r) => r.status === 'mission_created').length,
    closed: rows.filter((r) => r.status === 'closed').length,
  }), [rows]);

  const apply = () => setFilters({ search: searchInput, status: statusInput, type: typeInput });
  const reset = () => {
    setSearchInput(''); setStatusInput(''); setTypeInput('');
    setFilters({ search: '', status: '', type: '' });
  };

  return (
    <>
      <AgentPageHead
        title="Suivi des dossiers"
        subtitle="Avancement des dossiers transmis, dernière activité et accès à l'historique."
      />

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <AgentStat icon={<ClipboardList size={18} />} label="Dossiers suivis" value={stats.total} />
        <AgentStat icon={<Clock size={18} />} label="En cours" value={stats.inProgress} foot="Affectés ou en examen" tone="warn" />
        <AgentStat icon={<Send size={18} />} label="Missions créées" value={stats.missions} tone="ok" />
        <AgentStat icon={<ClipboardList size={18} />} label="Dossiers clos" value={stats.closed} />
      </div>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}

      <div className="cp-toolbar">
        <label className="cp-field cp-field--wide" style={{ marginBottom: 0 }}>
          <span>Recherche</span>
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
        </label>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={statusInput} onChange={(e) => setStatusInput(e.target.value)}>
            {REQUEST_STATUS_OPTIONS.map((o) => <option key={o.value || 'all'} value={o.value}>{o.label}</option>)}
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
          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={apply}>
            <Search size={15} /> Rechercher
          </button>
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
        <AgentEmpty title="Aucun dossier à suivre" hint="Les dossiers traités par le centre d'appels apparaîtront ici." />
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
                <th>Objet</th>
                <th>Agent</th>
                <th>Créé le</th>
                <th>Dernière activité</th>
                <th>Statut</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.publicId}>
                  <td className="is-ref">{r.reference}</td>
                  <td className="is-strong">{clientName(r)}</td>
                  <td><ClientTypePill type={r.clientAccountType} /></td>
                  <td>{r.title}</td>
                  <td className="is-muted">{r.agentName ?? 'Non affecté'}</td>
                  <td className="is-muted">{formatDate(r.createdAt)}</td>
                  <td className="is-muted">{formatDateTime(r.updatedAt ?? r.createdAt)}</td>
                  <td><StatusPill status={r.status} label={statusLabel('request', r.status)} /></td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button
                      type="button"
                      className="cp-btn cp-btn--secondary cp-btn--sm"
                      onClick={() => navigate(`/espace-agent/demandes/${r.publicId}`)}
                    >
                      Suivre <ArrowRight size={14} />
                    </button>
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
