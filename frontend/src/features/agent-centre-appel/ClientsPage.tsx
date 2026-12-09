// Clients — annuaire consultable par l'agent du centre d'appels.
// Les données proviennent de l'endpoint dédié `/users/call-center/clients`
// (clients actifs uniquement) et des demandes visibles pour l'agent, ce qui
// permet d'afficher le nombre de demandes et l'historique sans élargir les droits.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Eye,
  FolderOpen,
  MessageSquare,
  Phone,
  RotateCcw,
  Search,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { requestsApi, usersApi, type AdminUser, type RequestItem } from '../../api/endpoints';
import { formatDate, statusLabel } from '../../common/format';
import {
  AgentEmpty,
  AgentNoResult,
  AgentPageHead,
  AgentSpinner,
  AgentStat,
  ClientTypePill,
  StatusPill,
  userStatusLabel,
} from './agent-ui';

function nameOf(u: AdminUser): string {
  return u.businessName || `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.email || u.publicId;
}

function isCompany(u: AdminUser): boolean {
  return u.accountType === 'company' || (u.roles ?? []).includes('client_company');
}

export function ClientsPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<AdminUser[]>([]);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<AdminUser | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [typeInput, setTypeInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [filters, setFilters] = useState({ search: '', type: '', status: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [clients, demandes] = await Promise.all([
        usersApi.callCenterClients(),
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => ({ items: [] as RequestItem[], total: 0 })),
      ]);
      setRows(clients.items ?? []);
      setRequests(Array.isArray(demandes) ? demandes : demandes.items ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les clients sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const countByClient = useMemo(() => {
    const map = new Map<string, number>();
    requests.forEach((r) => {
      if (!r.clientPublicId) return;
      map.set(r.clientPublicId, (map.get(r.clientPublicId) ?? 0) + 1);
    });
    return map;
  }, [requests]);

  const filtered = useMemo(() => {
    const needle = filters.search.trim().toLowerCase();
    return rows.filter((u) => {
      if (needle) {
        const hay = `${u.publicId} ${nameOf(u)} ${u.email ?? ''} ${u.phone ?? ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      if (filters.type === 'particular' && isCompany(u)) return false;
      if (filters.type === 'company' && !isCompany(u)) return false;
      if (filters.status && u.status !== filters.status) return false;
      return true;
    });
  }, [rows, filters]);

  const stats = useMemo(() => ({
    total: rows.length,
    companies: rows.filter(isCompany).length,
    withRequests: rows.filter((u) => (countByClient.get(u.publicId) ?? 0) > 0).length,
    suspended: rows.filter((u) => u.status === 'suspended').length,
  }), [rows, countByClient]);

  const selectedRequests = useMemo(
    () => (selected ? requests.filter((r) => r.clientPublicId === selected.publicId) : []),
    [requests, selected],
  );

  const apply = () => setFilters({ search: searchInput, type: typeInput, status: statusInput });
  const reset = () => {
    setSearchInput(''); setTypeInput(''); setStatusInput('');
    setFilters({ search: '', type: '', status: '' });
  };

  return (
    <>
      <AgentPageHead
        title="Clients"
        subtitle="Clients particuliers et entreprises : coordonnées, demandes associées et statut du compte."
      />

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <AgentStat icon={<Users size={18} />} label="Clients actifs" value={stats.total} foot="Particuliers et entreprises" />
        <AgentStat icon={<Building2 size={18} />} label="Entreprises" value={stats.companies} foot="Comptes professionnels" tone="ok" />
        <AgentStat icon={<MessageSquare size={18} />} label="Avec demandes" value={stats.withRequests} foot="Au moins un dossier" />
        <AgentStat icon={<UserRound size={18} />} label="Comptes suspendus" value={stats.suspended} foot="Accès restreint" tone="danger" />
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
                placeholder="Identifiant, nom, e-mail, téléphone…"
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
          <span>Statut du compte</span>
          <select className="cp-select" value={statusInput} onChange={(e) => setStatusInput(e.target.value)}>
            <option value="">Tous</option>
            <option value="active">Actif</option>
            <option value="pending_verification">En attente de vérification</option>
            <option value="suspended">Suspendu</option>
          </select>
        </label>
        <div className="cp-toolbar__actions">
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm cp-toolbar__reset" onClick={reset}>
            <RotateCcw size={15} /> Réinitialiser
          </button>
        </div>
      </div>

      <span className="cp-hint" style={{ display: 'block', marginBottom: 10 }}>
        {filtered.length} client(s) affiché(s)
      </span>

      {loading ? <AgentSpinner label="Chargement des clients…" /> : null}
      {!loading && rows.length === 0 ? (
        <AgentEmpty title="Aucun client actif" hint="Les comptes clients validés apparaîtront ici." />
      ) : null}
      {!loading && rows.length > 0 && filtered.length === 0 ? <AgentNoResult /> : null}

      {!loading && filtered.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table">
            <thead>
              <tr>
                <th>Identifiant</th>
                <th>Nom / raison sociale</th>
                <th>Type</th>
                <th>Téléphone</th>
                <th>E-mail</th>
                <th>Demandes</th>
                <th>Inscription</th>
                <th>Statut</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr key={u.publicId}>
                  <td className="is-ref">{u.publicId}</td>
                  <td className="is-strong">{nameOf(u)}</td>
                  <td><ClientTypePill type={isCompany(u) ? 'client_company' : 'client'} /></td>
                  <td className="is-muted">{u.phone ?? '—'}</td>
                  <td className="is-muted">{u.email ?? '—'}</td>
                  <td>{countByClient.get(u.publicId) ?? 0}</td>
                  <td className="is-muted">{formatDate(u.createdAt)}</td>
                  <td><StatusPill status={u.status} label={userStatusLabel(u.status)} /></td>
                  <td className="agent-actions">
                    <button type="button" className="cp-btn cp-btn--profil cp-btn--sm" onClick={() => setSelected(u)}>
                      <Eye size={14} /> Profil
                    </button>
                    <button
                      type="button"
                      className="cp-btn cp-btn--dossier cp-btn--sm"
                      onClick={() => navigate('/espace-agent/dossiers-clients')}
                    >
                      <FolderOpen size={14} /> Dossiers
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {selected ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setSelected(null)}>
          <div
            className="cp-modal cp-modal--lg"
            role="dialog"
            aria-modal="true"
            aria-label={`Profil de ${nameOf(selected)}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cp-modal__head">
              <div>
                <h2>{nameOf(selected)}</h2>
                <small>{selected.publicId} · {isCompany(selected) ? 'Entreprise' : 'Particulier'}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setSelected(null)} aria-label="Fermer">
                <X size={16} />
              </button>
            </div>
            <div className="cp-modal__body">
              <div className="agent-fiche-section">
                <h3>Identité et coordonnées</h3>
                <table className="agent-fiche">
                  <tbody>
                    <tr><th>Identifiant</th><td>{selected.publicId}</td></tr>
                    <tr><th>Nom / raison sociale</th><td>{nameOf(selected)}</td></tr>
                    <tr><th>Type de compte</th><td><ClientTypePill type={isCompany(selected) ? 'client_company' : 'client'} /></td></tr>
                    <tr><th>Prénom</th><td>{selected.firstName ?? '—'}</td></tr>
                    <tr><th>Nom</th><td>{selected.lastName ?? '—'}</td></tr>
                    {isCompany(selected) ? <tr><th>Raison sociale</th><td>{selected.businessName ?? '—'}</td></tr> : null}
                    <tr><th>Téléphone</th><td>{selected.phone ?? '—'}</td></tr>
                    <tr><th>E-mail</th><td>{selected.email ?? '—'}</td></tr>
                    <tr><th>Adresse</th><td>{selected.address ?? selected.addressLine ?? '—'}</td></tr>
                    <tr><th>Ville / zone</th><td>{[selected.city, selected.zone].filter(Boolean).join(' · ') || '—'}</td></tr>
                    <tr><th>Date de naissance</th><td>{selected.birthDate ? formatDate(selected.birthDate) : '—'}</td></tr>
                    <tr><th>Fonction</th><td>{selected.fonction ?? '—'}</td></tr>
                  </tbody>
                </table>
              </div>

              <div className="agent-fiche-section">
                <h3>Compte et activité</h3>
                <table className="agent-fiche">
                  <tbody>
                    <tr><th>Statut du compte</th><td><StatusPill status={selected.status} label={userStatusLabel(selected.status)} /></td></tr>
                    <tr><th>Inscription</th><td>{formatDate(selected.createdAt)}</td></tr>
                    <tr><th>Demandes</th><td>{selectedRequests.length}</td></tr>
                  </tbody>
                </table>
              </div>

              <h3 className="agent-fiche-title">Historique des demandes</h3>
              {selectedRequests.length === 0 ? (
                <div className="cp-empty" style={{ padding: '20px 10px' }}>
                  <span>Aucune demande visible pour ce client.</span>
                </div>
              ) : (
                <div className="cp-table-wrap">
                  <table className="cp-table" style={{ minWidth: 520 }}>
                    <thead>
                      <tr>
                        <th>Référence</th>
                        <th>Objet</th>
                        <th>Date</th>
                        <th>Statut</th>
                        <th style={{ textAlign: 'right' }}>Ouvrir</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedRequests.map((r) => (
                        <tr key={r.publicId}>
                          <td className="is-ref">{r.reference}</td>
                          <td>{r.title}</td>
                          <td className="is-muted">{formatDate(r.createdAt)}</td>
                          <td><StatusPill status={r.status} label={statusLabel('request', r.status)} /></td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="cp-link"
                              onClick={() => navigate(`/espace-agent/demandes/${r.publicId}`)}
                            >
                              Consulter <ArrowRight size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => navigate('/espace-agent/messages')}>
                <MessageSquare size={14} /> Conversations
              </button>
              {selected.phone ? (
                <a className="cp-btn cp-btn--secondary cp-btn--sm" href={`tel:${selected.phone}`}>
                  <Phone size={14} /> Appeler
                </a>
              ) : null}
              <button
                type="button"
                className="cp-btn cp-btn--secondary cp-btn--sm"
                onClick={() => navigate('/espace-agent/dossiers-clients')}
              >
                <FolderOpen size={14} /> Demandes et dossiers
              </button>
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setSelected(null)}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
