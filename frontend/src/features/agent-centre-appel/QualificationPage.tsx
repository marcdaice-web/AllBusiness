// Prise en charge des demandes — file dédiée de l'agent.
// L'examen complet (pièces, corrections, assistant IA, signature et
// transmission) reste centralisé dans le détail du dossier afin d'éviter
// toute duplication. Cette page sert de poste de travail filtré.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardCheck,
  FileText,
  Inbox,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { requestsApi, type RequestItem } from '../../api/endpoints';
import { formatDate, statusLabel } from '../../common/format';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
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

const QUALIFICATION_STATUSES = ['submitted', 'in_review'];

export function QualificationPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<RequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice, 3000);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [complementFor, setComplementFor] = useState<RequestItem | null>(null);
  const [complementNote, setComplementNote] = useState('');
  const [complementError, setComplementError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [typeInput, setTypeInput] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', type: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await requestsApi.list({ page: 1, pageSize: 100 });
      setRows(Array.isArray(res) ? res : res.items ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les demandes sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const queue = useMemo(
    () => rows.filter((r) => QUALIFICATION_STATUSES.includes(r.status)),
    [rows],
  );

  const filtered = useMemo(() => {
    const needle = filters.search.trim().toLowerCase();
    return queue.filter((r) => {
      if (needle && !`${r.reference} ${r.title} ${clientName(r)} ${r.categoryName ?? ''}`.toLowerCase().includes(needle)) return false;
      if (filters.status && r.status !== filters.status) return false;
      if (filters.type === 'particular' && r.clientAccountType === 'client_company') return false;
      if (filters.type === 'company' && r.clientAccountType !== 'client_company') return false;
      return true;
    });
  }, [queue, filters]);

  const stats = useMemo(() => ({
    queue: queue.length,
    submitted: queue.filter((r) => r.status === 'submitted').length,
    inReview: queue.filter((r) => r.status === 'in_review').length,
    withoutBudget: queue.filter((r) => !r.budgetFcfa).length,
  }), [queue]);

  const apply = () => setFilters({ search: searchInput, status: statusInput, type: typeInput });
  const reset = () => {
    setSearchInput(''); setStatusInput(''); setTypeInput('');
    setFilters({ search: '', status: '', type: '' });
  };

  const takeCharge = async (request: RequestItem) => {
    setError('');
    setNotice('');
    setBusyId(request.publicId);
    try {
      await requestsApi.setStatus(request.publicId, 'in_review', 'Prise en charge pour qualification');
      setNotice(`La demande ${request.reference} est désormais en cours de qualification.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action impossible sur cette demande.');
    } finally {
      setBusyId(null);
    }
  };

  const askComplement = async () => {
    if (!complementFor) return;
    if (complementNote.trim().length < 5) {
      setComplementError('Précisez les compléments attendus (5 caractères minimum).');
      return;
    }
    setError('');
    setNotice('');
    setComplementError('');
    setBusyId(complementFor.publicId);
    try {
      await requestsApi.setStatus(
        complementFor.publicId,
        'in_review',
        `Compléments demandés : ${complementNote.trim()}`,
      );
      setNotice(`Compléments demandés pour la demande ${complementFor.reference}.`);
      setComplementFor(null);
      setComplementNote('');
      await load();
    } catch (err) {
      setComplementError(err instanceof ApiError ? err.message : 'Action impossible sur cette demande.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <AgentPageHead
        title="Prise en charge"
        subtitle="Examiner le besoin, vérifier les pièces et les informations, puis prendre en charge le dossier avant sa transmission."
      />

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <AgentStat icon={<Inbox size={18} />} label="File de qualification" value={stats.queue} foot="Demandes reçues non qualifiées" />
        <AgentStat icon={<FileText size={18} />} label="Soumises" value={stats.submitted} foot="À prendre en charge" tone="warn" />
        <AgentStat icon={<ClipboardCheck size={18} />} label="En examen" value={stats.inReview} foot="Qualification en cours" />
        <AgentStat icon={<FileText size={18} />} label="Sans budget" value={stats.withoutBudget} foot="Information à compléter" tone="danger" />
      </div>

      <div className="agent-note">
        <ClipboardCheck size={15} />
        <span>
          Ouvrez un dossier pour consulter ses pièces, vérifier les informations, demander des
          compléments ou effectuer les corrections autorisées. La signature et la transmission au
          responsable des opérations s’effectuent depuis le dossier.
        </span>
      </div>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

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
                placeholder="Référence, client, objet, secteur…"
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
            <option value="">Tous</option>
            <option value="submitted">Soumise</option>
            <option value="in_review">En examen</option>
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
        {filtered.length} demande(s) affichée(s)
      </span>

      {loading ? <AgentSpinner label="Chargement de la file de qualification…" /> : null}
      {!loading && queue.length === 0 ? (
        <AgentEmpty title="Aucune demande à qualifier" hint="Les demandes soumises apparaîtront ici." />
      ) : null}
      {!loading && queue.length > 0 && filtered.length === 0 ? <AgentNoResult /> : null}

      {!loading && filtered.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Client</th>
                <th>Type</th>
                <th>Besoin</th>
                <th>Secteur</th>
                <th>Reçue le</th>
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
                  <td className="is-muted">{r.categoryName ?? '—'}</td>
                  <td className="is-muted">{formatDate(r.createdAt)}</td>
                  <td><StatusPill status={r.status} label={statusLabel('request', r.status)} /></td>
                  <td className="agent-actions">
                    {r.status === 'submitted' ? (
                      <button
                        type="button"
                        className="cp-btn cp-btn--secondary cp-btn--sm"
                        disabled={busyId === r.publicId}
                        onClick={() => void takeCharge(r)}
                      >
                        Prendre en charge
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="cp-btn cp-btn--ghost cp-btn--sm"
                      disabled={busyId === r.publicId}
                      onClick={() => { setComplementFor(r); setComplementNote(''); setComplementError(''); }}
                    >
                      Compléments
                    </button>
                    <button
                      type="button"
                      className="cp-btn cp-btn--primary cp-btn--sm"
                      onClick={() => navigate(`/espace-agent/dossiers-clients/${r.publicId}`, { state: { backTo: '/espace-agent/qualification', backLabel: 'Retour à la prise en charge' } })}
                    >
                      Qualifier <ArrowRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {complementFor ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setComplementFor(null)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Demander des compléments" onClick={(e) => e.stopPropagation()}>
            <div className="cp-modal__head">
              <div>
                <h2>Demander des compléments</h2>
                <small>Demande {complementFor.reference} · {complementFor.title}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setComplementFor(null)} aria-label="Fermer"><X size={16} /></button>
            </div>
            <div className="cp-modal__body">
              {complementError ? <div className="cp-alert cp-alert--error">{complementError}</div> : null}
              <label className="cp-field">
                <span>Compléments attendus</span>
                <textarea
                  className="cp-input"
                  rows={4}
                  value={complementNote}
                  onChange={(e) => setComplementNote(e.target.value)}
                  placeholder="Ex. : joindre le plan du local, préciser les dates d’intervention…"
                />
              </label>
              <p className="cp-hint">La demande sera conservée dans l’historique du dossier.</p>
            </div>
            <div className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setComplementFor(null)}>Annuler</button>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busyId === complementFor.publicId} onClick={() => void askComplement()}>
                {busyId === complementFor.publicId ? 'Enregistrement…' : 'Demander les compléments'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
