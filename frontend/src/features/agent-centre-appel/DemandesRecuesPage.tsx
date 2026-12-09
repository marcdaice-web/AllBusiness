// Demandes reçues — file de travail de l'agent du centre d'appels.
// L'agent consulte, filtre et prend en charge les demandes ; le détail est une
// fiche de consultation (aucune action de validation dans la consultation).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  Inbox,
  KeyRound,
  RotateCcw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { Modal } from '../../components/ui';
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
  REQUEST_STATUS_OPTIONS,
} from './agent-ui';

const FILTERS_KEY = 'ab_agent_demandes_filters';
const SCROLL_KEY = 'ab_agent_demandes_scroll';

function isCompany(type?: string | null): boolean {
  return type === 'client_company' || type === 'company';
}

function clientName(r: RequestItem): string {
  const person = `${r.clientFirstName ?? ''} ${r.clientLastName ?? ''}`.trim();
  return person || 'Client';
}

type Filters = { search: string; type: string; sector: string; status: string };

function readStoredFilters(): Filters {
  try {
    const raw = sessionStorage.getItem(FILTERS_KEY);
    if (!raw) return { search: '', type: '', sector: '', status: '' };
    const parsed = JSON.parse(raw) as Partial<Filters>;
    return {
      search: parsed.search ?? '',
      type: parsed.type ?? '',
      sector: parsed.sector ?? '',
      status: parsed.status ?? '',
    };
  } catch {
    return { search: '', type: '', sector: '', status: '' };
  }
}

export function DemandesRecuesPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<RequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // Les messages temporaires (prise en charge, qualification…) disparaissent après 3 s.
  useAutoDismiss(notice, setNotice, 3000);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Suppression définitive : mot de passe de l'agent vérifié côté serveur.
  const [deleting, setDeleting] = useState<RequestItem | null>(null);
  const [deletePwd, setDeletePwd] = useState('');
  const [showDeletePwd, setShowDeletePwd] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [searchInput, setSearchInput] = useState(() => readStoredFilters().search);
  const [typeInput, setTypeInput] = useState(() => readStoredFilters().type);
  const [sectorInput, setSectorInput] = useState(() => readStoredFilters().sector);
  const [statusInput, setStatusInput] = useState(() => readStoredFilters().status);
  const [filters, setFilters] = useState<Filters>(() => readStoredFilters());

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

  // Retour depuis une demande : on restaure la position exacte de la liste.
  useEffect(() => {
    if (loading) return;
    const stored = Number(sessionStorage.getItem(SCROLL_KEY) ?? 0);
    if (stored > 0) {
      window.requestAnimationFrame(() => window.scrollTo({ top: stored }));
      sessionStorage.removeItem(SCROLL_KEY);
    }
  }, [loading]);

  const sectors = useMemo(
    () => Array.from(new Set(rows.map((r) => r.categoryName).filter((v): v is string => Boolean(v)))).sort(),
    [rows],
  );

  const filtered = useMemo(() => {
    const needle = filters.search.trim().toLowerCase();
    return rows.filter((r) => {
      if (needle) {
        const hay = `${r.reference} ${r.title} ${clientName(r)} ${r.location}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      if (filters.type === 'particular' && isCompany(r.clientAccountType)) return false;
      if (filters.type === 'company' && !isCompany(r.clientAccountType)) return false;
      if (filters.sector && r.categoryName !== filters.sector) return false;
      if (filters.status && r.status !== filters.status) return false;
      return true;
    });
  }, [rows, filters]);

  const stats = useMemo(() => ({
    total: rows.length,
    pending: rows.filter((r) => r.status === 'submitted' || r.status === 'in_review').length,
    assigned: rows.filter((r) => r.status === 'assigned').length,
    clients: new Set(rows.map((r) => clientName(r))).size,
  }), [rows]);

  const apply = () => {
    const next = { search: searchInput, type: typeInput, sector: sectorInput, status: statusInput };
    setFilters(next);
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(next));
  };

  const reset = () => {
    setSearchInput(''); setTypeInput(''); setSectorInput(''); setStatusInput('');
    const empty = { search: '', type: '', sector: '', status: '' };
    setFilters(empty);
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(empty));
  };

  const openRequest = (request: RequestItem) => {
    sessionStorage.setItem(SCROLL_KEY, String(window.scrollY));
    navigate(`/espace-agent/demandes/${request.publicId}`, { state: { fromDemandes: true } });
  };

  const activeFilters = Object.values(filters).filter(Boolean).length;

  const closeDelete = () => {
    setDeleting(null);
    setDeletePwd('');
    setShowDeletePwd(false);
    setDeleteError('');
  };

  const removeRequest = async () => {
    if (!deleting) return;
    if (!deletePwd.trim()) {
      setDeleteError('Saisissez le mot de passe de votre compte agent.');
      return;
    }
    setDeleteBusy(true);
    setDeleteError('');
    try {
      const res = await requestsApi.remove(deleting.publicId, deletePwd);
      setRows((prev) => prev.filter((r) => r.publicId !== deleting.publicId));
      setNotice(`Le dossier ${res.reference} a été supprimé définitivement. Le client a été informé.`);
      closeDelete();
      await load();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Suppression refusée.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const takeCharge = async (request: RequestItem) => {
    setError('');
    setNotice('');
    setBusyId(request.publicId);
    try {
      await requestsApi.setStatus(request.publicId, 'in_review', 'Prise en charge par le centre d’appels');
      setNotice(`La demande ${request.reference} est prise en charge.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action impossible sur cette demande.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <AgentPageHead
        title="Demandes reçues"
        subtitle="Recevoir, consulter et prendre en charge les demandes des clients avant leur qualification."
      />

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <AgentStat icon={<Inbox size={18} />} label="Demandes reçues" value={stats.total} foot="Toutes périodes" />
        <AgentStat icon={<FileText size={18} />} label="À traiter" value={stats.pending} foot="Soumises ou en examen" tone="warn" />
        <AgentStat icon={<ClipboardList size={18} />} label="Affectées" value={stats.assigned} foot="En cours de traitement" tone="ok" />
        <AgentStat icon={<Users size={18} />} label="Clients concernés" value={stats.clients} foot="Particuliers et entreprises" />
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
                placeholder="Référence, client, objet, lieu…"
              />
            </div>
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={apply}>
              <Search size={15} /> Rechercher
            </button>
          </div>
        </div>
        <label className="cp-field">
          <span>Type de client</span>
          <select className="cp-select" value={typeInput} onChange={(e) => setTypeInput(e.target.value)}>
            <option value="">Tous</option>
            <option value="particular">Particulier</option>
            <option value="company">Entreprise</option>
          </select>
        </label>
        <label className="cp-field">
          <span>Secteur</span>
          <select className="cp-select" value={sectorInput} onChange={(e) => setSectorInput(e.target.value)}>
            <option value="">Tous</option>
            {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={statusInput} onChange={(e) => setStatusInput(e.target.value)}>
            {REQUEST_STATUS_OPTIONS.map((o) => <option key={o.value || 'all'} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <div className="cp-toolbar__actions">
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm cp-toolbar__reset" onClick={reset}>
            <RotateCcw size={15} /> Réinitialiser
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <span className="cp-hint">
          {filtered.length} demande(s) affichée(s){activeFilters ? ` · ${activeFilters} filtre(s) actif(s)` : ''}
        </span>
      </div>

      {loading ? <AgentSpinner label="Chargement des demandes…" /> : null}
      {!loading && rows.length === 0 ? (
        <AgentEmpty title="Aucune demande reçue" hint="Les nouvelles demandes des clients apparaîtront ici." />
      ) : null}
      {!loading && rows.length > 0 && filtered.length === 0 ? <AgentNoResult /> : null}

      {!loading && filtered.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table agent-demandes-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Client</th>
                <th>Type</th>
                <th>Secteur</th>
                <th>Objet et lieu</th>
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
                  <td className="is-muted">{r.categoryName ?? '—'}</td>
                  <td>
                    <strong className="agent-cell-title">{r.title}</strong>
                    <small className="agent-cell-sub">{r.location}</small>
                  </td>
                  <td className="is-muted">{formatDate(r.createdAt)}</td>
                  <td><StatusPill status={r.status} label={statusLabel('request', r.status)} /></td>
                  <td className="agent-actions">
                    <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => openRequest(r)}>
                      <Eye size={14} /> Consulter
                    </button>
                    {r.status === 'submitted' ? (
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost cp-btn--sm"
                        disabled={busyId === r.publicId}
                        onClick={() => void takeCharge(r)}
                      >
                        Prendre en charge
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="cp-btn cp-btn--primary cp-btn--sm"
                      onClick={() => navigate('/espace-agent/qualification')}
                    >
                      <ClipboardCheck size={14} /> Qualifier
                    </button>
                    <button
                      type="button"
                      className="cp-btn cp-btn--danger cp-btn--sm"
                      title="Supprimer définitivement ce dossier"
                      onClick={() => { setDeleting(r); setDeletePwd(''); setShowDeletePwd(false); setDeleteError(''); }}
                    >
                      <Trash2 size={14} /> Supprimer
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* Suppression définitive — mot de passe masqué par défaut, affichable. */}
      <Modal
        open={deleting !== null}
        title={`Supprimer le dossier ${deleting?.reference ?? ''}`}
        onClose={closeDelete}
      >
        {deleteError ? <div className="cp-alert cp-alert--error">{deleteError}</div> : null}
        <p className="cp-hint">
          Cette action supprime définitivement le dossier et tous les documents associés.
          Le client sera informé qu’il doit soumettre une nouvelle demande.
        </p>
        <div className="cp-field">
          <span>Mot de passe de votre compte agent *</span>
          <div className="kyc-doc-row__actions" style={{ marginTop: 6 }}>
            <input
              className="cp-input"
              type={showDeletePwd ? 'text' : 'password'}
              value={deletePwd}
              autoComplete="current-password"
              onChange={(e) => setDeletePwd(e.target.value)}
            />
            <button
              type="button"
              className="cp-icon-btn"
              title={showDeletePwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              aria-label={showDeletePwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              onClick={() => setShowDeletePwd((v) => !v)}
            >
              {showDeletePwd ? <EyeOff size={16} /> : <KeyRound size={16} />}
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button
            type="button"
            className="cp-btn cp-btn--danger cp-btn--sm"
            disabled={deleteBusy || !deletePwd.trim()}
            onClick={() => void removeRequest()}
          >
            <Trash2 size={14} /> {deleteBusy ? 'Suppression…' : 'Supprimer définitivement'}
          </button>
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={closeDelete}>
            Annuler
          </button>
        </div>
      </Modal>
    </>
  );
}
