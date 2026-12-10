// Assistance intelligente par IA — poste de travail dédié de l'agent.
// L'analyse reste une aide à la décision : chaque proposition est acceptée,
// modifiée, rejetée, relancée ou annulée par l'agent dans le panneau.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Eye, FileText, RotateCcw, Search, X } from 'lucide-react';
import { ApiError } from '../../api/client';
import { requestsApi, type RequestItem } from '../../api/endpoints';
import { formatDate, statusLabel } from '../../common/format';
import { AssistantPanel } from '../assistant/AssistantPanel';
import {
  AgentEmpty,
  AgentNoResult,
  AgentPageHead,
  AgentSpinner,
  StatusPill,
  REQUEST_STATUS_OPTIONS,
} from './agent-ui';
import '../requests/requests.css';

function clientName(r: RequestItem): string {
  return `${r.clientFirstName ?? ''} ${r.clientLastName ?? ''}`.trim() || 'Client';
}

export function AssistantIAPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const preselected = (location.state as { requestPublicId?: string } | null)?.requestPublicId ?? null;
  const [rows, setRows] = useState<RequestItem[]>([]);
  const [selected, setSelected] = useState<string | null>(preselected);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [typeInput, setTypeInput] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', type: '' });
  const [infoOpen, setInfoOpen] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await requestsApi.list({ page: 1, pageSize: 100 });
      const list = Array.isArray(res) ? res : res.items ?? [];
      setRows(list);
      setSelected((current) => current ?? preselected ?? list[0]?.publicId ?? null);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les dossiers sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, [preselected]);

  useEffect(() => { void load(); }, [load]);

  // Recherche texte + deux filtres réellement utiles pour l'analyse :
  // l'avancement du dossier et le type de client.
  const filtered = useMemo(() => {
    const needle = searchInput.trim().toLowerCase();
    return rows.filter((r) => {
      if (needle && !`${r.reference} ${r.title} ${clientName(r)}`.toLowerCase().includes(needle)) return false;
      if (statusInput && r.status !== statusInput) return false;
      if (typeInput === 'particular' && r.clientAccountType === 'client_company') return false;
      if (typeInput === 'company' && r.clientAccountType !== 'client_company') return false;
      return true;
    });
  }, [rows, searchInput, statusInput, typeInput]);

  const apply = () => setFilters({ search: searchInput, status: statusInput, type: typeInput });
  const reset = () => {
    setSearchInput(''); setStatusInput(''); setTypeInput('');
    setFilters({ search: '', status: '', type: '' });
  };

  const active = rows.find((r) => r.publicId === selected) ?? null;

  useEffect(() => { setInfoOpen(true); }, [selected]);

  return (
    <>
      <AgentPageHead title="Assistance intelligente par IA" />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}

      <div className="cp-toolbar agent-assistant-toolbar">
        <div className="cp-field agent-assistant-search" style={{ marginBottom: 0 }}>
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
        </div>
        <div className="cp-toolbar__actions agent-assistant-actions">
          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm cp-toolbar__reset" onClick={() => { apply(); setSearchInput(''); setStatusInput(''); setTypeInput(''); }}>
            <Search size={15} /> Rechercher
          </button>
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm cp-toolbar__reset" onClick={reset}>
            <RotateCcw size={15} /> Réinitialiser
          </button>
        </div>
        <label className="cp-field agent-assistant-filter">
          <span>Statut du dossier</span>
          <select className="cp-select" value={statusInput} onChange={(e) => { setStatusInput(e.target.value); setFilters((f) => ({ ...f, status: e.target.value })); }}>
            {REQUEST_STATUS_OPTIONS.map((o) => <option key={o.value || 'all'} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="cp-field agent-assistant-filter">
          <span>Type de client</span>
          <select className="cp-select" value={typeInput} onChange={(e) => { setTypeInput(e.target.value); setFilters((f) => ({ ...f, type: e.target.value })); }}>
            <option value="">Tous</option>
            <option value="particular">Particulier</option>
            <option value="company">Entreprise</option>
          </select>
        </label>
      </div>

      {loading ? <AgentSpinner label="Chargement des dossiers…" /> : null}
      {!loading && rows.length === 0 ? (
        <AgentEmpty title="Aucun dossier à analyser" hint="Les demandes reçues apparaîtront ici." />
      ) : null}
      {!loading && rows.length > 0 && filtered.length === 0 ? <AgentNoResult /> : null}

      {!loading && filtered.length > 0 ? (
        <div className="assistant-workspace">
          <aside className="cp-card assistant-workspace__list" aria-label="Dossiers à analyser">
            <div className="cp-card__head">
              <div>
                <h2>Dossiers</h2>
                <p>{filtered.length} dossier(s) accessible(s)</p>
              </div>
            </div>
            <div className="cp-card__body assistant-workspace__items">
              {filtered.map((r) => (
                <button
                  key={r.publicId}
                  type="button"
                  className={`assistant-workspace__item${r.publicId === selected ? ' is-active' : ''}`}
                  onClick={() => setSelected(r.publicId)}
                >
                  <span className="assistant-workspace__icon"><FileText size={15} /></span>
                  <span className="assistant-workspace__body">
                    <strong>{r.title}</strong>
                    <small>{r.reference} · {clientName(r)} · {formatDate(r.createdAt)}</small>
                  </span>
                  <StatusPill status={r.status} label={statusLabel('request', r.status)} />
                </button>
              ))}
            </div>
          </aside>

          <div className="assistant-workspace__panel">
            {active ? (
              <>
                {infoOpen ? (
                  <section className="cp-card assistant-request-info" aria-label="Informations de la demande">
                    <div className="cp-card__head">
                      <div>
                        <h2>Informations de la demande</h2>
                        <p>Fiche du dossier soumis à l’analyse.</p>
                      </div>
                      <button
                        type="button"
                        className="cp-icon-btn"
                        onClick={() => setInfoOpen(false)}
                        title="Fermer les informations de la demande"
                        aria-label="Fermer les informations de la demande"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <div className="cp-card__body">
                      <table className="agent-fiche">
                        <tbody>
                          <tr><th>Référence</th><td>{active.reference}</td><th>Statut</th><td>{statusLabel('request', active.status)}</td></tr>
                          <tr><th>Client</th><td>{clientName(active)}</td><th>Type de client</th><td>{active.clientAccountType === 'client_company' ? 'Entreprise' : 'Particulier'}</td></tr>
                          <tr><th>Secteur</th><td>{active.categoryName ?? 'Non précisé'}</td><th>Lieu</th><td>{active.location}</td></tr>
                          <tr><th>Budget indicatif</th><td>{active.budgetFcfa ? `${active.budgetFcfa.toLocaleString('fr-FR')} FCFA` : '—'}</td><th>Reçue le</th><td>{formatDate(active.createdAt)}</td></tr>
                          <tr><th>Objet</th><td colSpan={3}>{active.title}</td></tr>
                        </tbody>
                      </table>
                    </div>
                  </section>
                ) : (
                  <button
                    type="button"
                    className="cp-btn cp-btn--secondary cp-btn--sm assistant-request-info__reopen"
                    onClick={() => setInfoOpen(true)}
                  >
                    <Eye size={14} /> Afficher les informations de la demande
                  </button>
                )}
                <AssistantPanel
                  key={active.publicId}
                  requestPublicId={active.publicId}
                  requireStart
                  onDecision={(action) => {
                    if (action === 'cancel') setInfoOpen(false);
                    // Proposition acceptée : l'agent poursuit immédiatement le
                    // traitement dans « Dossier client », action « Ouvrir ».
                    if (action === 'accept') {
                      navigate(`/espace-agent/dossiers-clients/${active.publicId}`, {
                        state: {
                          backTo: '/espace-agent/assistance-ia',
                          backLabel: 'Retour à l’assistance intelligente',
                        },
                      });
                    }
                  }}
                />
              </>
            ) : (
              <AgentEmpty title="Sélectionnez un dossier" hint="Choisissez une demande pour lancer l’analyse." />
            )}
          </div>
        </div>
      ) : null}

      <p className="agent-note-inline assistant-ai-footer">
        L’assistance intelligente facilite l’analyse et la prise de décision. La décision finale appartient toujours à l’utilisateur habilité.
      </p>
    </>
  );
}
