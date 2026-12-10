// Gestion et attribution des prestataires — responsable des opérations.
// Indicateurs réels, annuaire filtrable (secteur, sous-secteur, localisation,
// disponibilité), profils, comparaison, attribution effective et historique.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  ClipboardList,
  Columns3,
  Eye,
  FileSignature,
  FileText,
  MapPin,
  RotateCcw,
  Search,
  Send,
  Star,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  catalogApi,
  missionsApi,
  providersApi,
  requestsApi,
  type CatalogNode,
  type MissionDetail,
  type ProviderProfile,
  type ProviderRow,
  type RequestItem,
} from '../../api/endpoints';
import { dateRangeError, formatDate, formatDateTime, formatFcfa, statusLabel, todayInputDate } from '../../common/format';
import { AgentEmpty, AgentPageHead, AgentSpinner, StatusPill } from '../agent-centre-appel/agent-ui';

type Tab = 'disponibles' | 'occupes' | 'attribuer' | 'affectations';

const ACTIVE = ['order_sent', 'accepted', 'deposit_pending', 'in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation'];
const DONE = ['completed', 'closed'];

function asList<T>(res: { items: T[] } | T[] | null): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

function providerName(p: ProviderRow): string {
  return p.business_name || p.legal_name || `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || 'Prestataire';
}

function specialtiesOf(p: ProviderRow): string[] {
  return (p.specialties ?? '')
    .split(/[·,;/]/)
    .map((value) => value.trim())
    .filter(Boolean);
}

function matchesNode(p: ProviderRow, node: string): boolean {
  const term = node.toLowerCase();
  return specialtiesOf(p).some((value) => value.toLowerCase().includes(term));
}

export function OpsProvidersPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('affectations');
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [catalog, setCatalog] = useState<CatalogNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useAutoDismiss(error, setError);
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('');
  const [subsectorFilter, setSubsectorFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [profileMissions, setProfileMissions] = useState<MissionDetail[]>([]);
  const [profileLoading, setProfileLoading] = useState(false);
  const [historyDetail, setHistoryDetail] = useState<MissionDetail | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [assignRequest, setAssignRequest] = useState<RequestItem | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [providerChoice, setProviderChoice] = useState<ProviderRow | null>(null);
  const [form, setForm] = useState({ amount: 0, startDate: '', endDate: '', commissionRatePct: 5, depositPct: 30 });
  const [busy, setBusy] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  // Nouvelle mission : le début doit être futur et la fin strictement après.
  const missionDateError = dateRangeError(form.startDate, form.endDate, { label: 'mission' });
  const today = todayInputDate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [providerRes, missionRes, requestRes, catalogRes] = await Promise.all([
        providersApi.list({}),
        missionsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null),
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        catalogApi.sectors().catch(() => [] as CatalogNode[]),
      ]);
      setProviders(providerRes.items ?? []);
      setMissions(asList(missionRes));
      setRequests(asList(requestRes));
      setCatalog(catalogRes ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Annuaire des prestataires indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Entrée directe depuis la validation d'un dossier : « Demandes à attribuer ».
  useEffect(() => {
    const requested = params.get('tab');
    if (requested === 'attribuer') setTab('attribuer');
  }, [params]);

  const missionsByProvider = useMemo(() => {
    const map = new Map<string, MissionDetail[]>();
    for (const mission of missions) {
      const key = mission.providerPublicId;
      if (!key) continue;
      map.set(key, [...(map.get(key) ?? []), mission]);
    }
    return map;
  }, [missions]);

  const eligibleProviders = useMemo(
    () => providers.filter((p) => p.kyc_status === 'approved' && p.status !== 'suspended'),
    [providers],
  );

  // Annuaire affiché : tous les prestataires non suspendus. Ceux dont le KYC
  // n'est pas validé restent visibles avec leur statut mais ne peuvent pas
  // recevoir de mission (règle R1).
  const candidateProviders = useMemo(
    () => providers.filter((p) => p.status !== 'suspended'),
    [providers],
  );

  const activeCount = useCallback(
    (publicId: string) => (missionsByProvider.get(publicId) ?? []).filter((m) => ACTIVE.includes(m.status)).length,
    [missionsByProvider],
  );

  const areaOptions = useMemo(() => {
    const values = new Set<string>();
    for (const provider of candidateProviders) {
      if (provider.city) values.add(provider.city);
      if (provider.zone) values.add(provider.zone);
      for (const area of (provider.service_areas ?? '').split(/[,;]/)) {
        const value = area.trim();
        if (value) values.add(value);
      }
    }
    return Array.from(values).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [candidateProviders]);

  const sectorOptions = useMemo(() => {
    if (catalog.length > 0) return catalog;
    const names = new Set<string>();
    for (const provider of candidateProviders) {
      for (const value of specialtiesOf(provider)) names.add(value);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'fr')).map((name, index) => ({
      id: index,
      name,
      slug: '',
      description: null,
      status: 'active',
      children: [],
    })) as CatalogNode[];
  }, [catalog, candidateProviders]);

  const activeSector = sectorOptions.find((node) => node.name === sectorFilter) ?? null;

  const tabProviders = useMemo(() => {
    if (tab === 'occupes') return candidateProviders.filter((p) => activeCount(p.public_id) > 0);
    if (tab === 'disponibles') return candidateProviders.filter((p) => activeCount(p.public_id) === 0);
    return candidateProviders;
  }, [candidateProviders, activeCount, tab]);

  const filteredProviders = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tabProviders.filter((p) => {
      if (sectorFilter && !matchesNode(p, sectorFilter)) return false;
      if (subsectorFilter && !matchesNode(p, subsectorFilter)) return false;
      if (areaFilter) {
        const hay = [p.city, p.zone, p.service_areas].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(areaFilter.toLowerCase())) return false;
      }
      if (availabilityFilter === 'available' && activeCount(p.public_id) > 0) return false;
      if (availabilityFilter === 'busy' && activeCount(p.public_id) === 0) return false;
      if (!term) return true;
      return [providerName(p), p.specialties, p.service_areas, p.city, p.zone]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [tabProviders, activeCount, search, sectorFilter, subsectorFilter, areaFilter, availabilityFilter]);

  const assignable = useMemo(() => {
    const inactive = ['refused', 'cancelled'];
    const assigned = new Set(
      missions
        .filter((m) => !inactive.includes(m.status))
        .map((m) => m.requestPublicId)
        .filter(Boolean),
    );
    return requests.filter(
      (r) => (r.status === 'mission_created' || r.status === 'assigned') && !assigned.has(r.publicId),
    );
  }, [requests, missions]);

  const historyRows = useMemo(() => {
    const term = historySearch.trim().toLowerCase();
    return missions
      .filter((m) => Boolean(m.providerPublicId))
      .filter((m) => !term || [m.publicId, m.title, m.providerFirstName, m.providerLastName, m.clientFirstName, m.clientLastName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [missions, historySearch]);

  const stats = useMemo(() => ({
    available: eligibleProviders.filter((p) => activeCount(p.public_id) === 0).length,
    busy: eligibleProviders.filter((p) => activeCount(p.public_id) > 0).length,
    pending: assignable.length,
    assignments: missions.filter((m) => Boolean(m.providerPublicId)).length,
  }), [eligibleProviders, activeCount, assignable, missions]);

  const toggleSelected = (publicId: string) => {
    setSelected((prev) =>
      prev.includes(publicId) ? prev.filter((id) => id !== publicId) : prev.length >= 4 ? prev : [...prev, publicId],
    );
  };

  const openHistoryDetail = async (publicId: string) => {
    setHistoryLoading(true);
    setError('');
    try {
      setHistoryDetail(await missionsApi.get(publicId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Mission indisponible.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const openProfile = async (publicId: string) => {
    setProfileLoading(true);
    try {
      setProfile(await providersApi.profile(publicId));
      setProfileMissions(missionsByProvider.get(publicId) ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Profil indisponible.');
    } finally {
      setProfileLoading(false);
    }
  };

  const startAssignment = useCallback((request: RequestItem) => {
    setAssignRequest(request);
    setProviderChoice(null);
    setPickerSearch('');
    setForm({
      amount: request.budgetFcfa ?? 0,
      startDate: request.desiredStartDate ? request.desiredStartDate.slice(0, 10) : '',
      endDate: request.desiredEndDate ? request.desiredEndDate.slice(0, 10) : '',
      commissionRatePct: 5,
      depositPct: 30,
    });
  }, []);

  // Lien direct depuis l'assistant (« Retenir ») : demande + prestataire.
  useEffect(() => {
    if (loading) return;
    const requestId = params.get('attribuer');
    if (!requestId) return;
    const providerId = params.get('prestataire');
    const request = requests.find((row) => row.publicId === requestId);
    const provider = eligibleProviders.find((row) => row.public_id === providerId);
    if (request) {
      startAssignment(request);
      setTab('attribuer');
      if (provider) setProviderChoice(provider);
    }
    const next = new URLSearchParams(params);
    next.delete('attribuer');
    next.delete('prestataire');
    setParams(next, { replace: true });
  }, [loading, params, requests, eligibleProviders, startAssignment, setParams]);

  const createMission = async () => {
    if (!assignRequest || !providerChoice) return;
    if (!Number.isInteger(form.amount) || form.amount <= 0) {
      setError('Le montant de la mission doit être un entier FCFA positif.');
      return;
    }
    if (missionDateError) {
      setError(missionDateError);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await missionsApi.create({
        requestPublicId: assignRequest.publicId,
        providerPublicId: providerChoice.public_id,
        amount: form.amount,
        depositPct: form.depositPct,
        commissionRatePct: form.commissionRatePct,
        ...(form.startDate ? { startDate: form.startDate } : {}),
        ...(form.endDate ? { endDate: form.endDate } : {}),
      });
      setNotice(`Mission créée et attribuée à ${providerName(providerChoice)}. Signez maintenant l’ordre de mission.`);
      setAssignRequest(null);
      setProviderChoice(null);
      await load();
      navigate('/espace-operations/ordres');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Attribution impossible.');
    } finally {
      setBusy(false);
    }
  };

  const pickerProviders = useMemo(() => {
    const term = pickerSearch.trim().toLowerCase();
    return eligibleProviders.filter((p) => !term || [providerName(p), p.specialties, p.service_areas, p.city]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(term)));
  }, [eligibleProviders, pickerSearch]);

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setSectorFilter('');
    setSubsectorFilter('');
    setAreaFilter('');
    setAvailabilityFilter('');
    setSelected([]);
  };

  return (
    <>
      <AgentPageHead title="Gestion des prestataires" />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <div className="ops-step-badges ops-providers-badges--4" role="tablist" aria-label="Indicateurs de gestion des prestataires">
        {[
          { key: 'affectations' as Tab, label: 'Attribution enregistrée', value: stats.assignments, tone: 'success' as const },
          { key: 'attribuer' as Tab, label: 'Demandes à attribuer', value: stats.pending, tone: 'primary' as const },
          { key: 'disponibles' as Tab, label: 'Prestataires disponibles', value: stats.available, tone: 'neutral' as const },
          { key: 'occupes' as Tab, label: 'Actuellement occupés', value: stats.busy, tone: 'warning' as const },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={"cpb-step-badge cpb-step-badge--" + item.tone + (tab === item.key ? ' is-active' : '')}
            style={{ cursor: 'pointer' }}
            onClick={() => setTab(item.key)}
          >
            <span className="cpb-step-badge__icon">
              {item.tone === 'success' ? <CheckCircle2 size={15} /> : item.tone === 'primary' ? <FileSignature size={15} /> : item.tone === 'neutral' ? <Users size={15} /> : <UserCheck size={15} />}
            </span>
            <span className="cpb-step-badge__text">
              <strong>{item.value}</strong>
              <small>{item.label}</small>
            </span>
          </button>
        ))}
      </div>

      {tab === 'disponibles' || tab === 'occupes' ? (
        <>
          <div className="ops-filters">
            <div className="ops-filters__row">
            <label className="cp-field ops-filter-search">
              <span>Recherche</span>
              <div className="ops-search-line">
                <input
                  className="cp-input"
                  placeholder="Nom, compétence, zone…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') setSearch(searchInput); }}
                />
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setSearch(searchInput)}>
                  <Search size={14} /> Rechercher
                </button>
              </div>
            </label>
            <label className="cp-field">
              <span>Secteur</span>
              <select className="cp-select" value={sectorFilter} onChange={(e) => { setSectorFilter(e.target.value); setSubsectorFilter(''); }}>
                <option value="">Tous les secteurs</option>
                {sectorOptions.map((node) => <option key={node.id} value={node.name}>{node.name}</option>)}
              </select>
            </label>
            <label className="cp-field">
              <span>Sous-secteur</span>
              <select className="cp-select" value={subsectorFilter} onChange={(e) => setSubsectorFilter(e.target.value)} disabled={!activeSector || activeSector.children.length === 0}>
                <option value="">{activeSector && activeSector.children.length > 0 ? 'Tous les sous-secteurs' : 'Aucun sous-secteur'}</option>
                {(activeSector?.children ?? []).map((child) => <option key={child.id} value={child.name}>{child.name}</option>)}
              </select>
            </label>
            <label className="cp-field">
              <span>Localisation</span>
              <select className="cp-select" value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}>
                <option value="">Toutes les zones</option>
                {areaOptions.map((area) => <option key={area} value={area}>{area}</option>)}
              </select>
            </label>
            <label className="cp-field">
              <span>Disponibilité</span>
              <select className="cp-select" value={availabilityFilter} onChange={(e) => setAvailabilityFilter(e.target.value)}>
                <option value="">Toutes</option>
                <option value="available">Disponible</option>
                <option value="busy">Occupé</option>
              </select>
            </label>
            </div>
            <div className="ops-filters__actions">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={resetFilters}>
                <RotateCcw size={14} /> Réinitialiser
              </button>
              <span className="cp-hint">{filteredProviders.length} prestataire(s)</span>
            </div>
          </div>

          <div className="ops-toolbar-note" style={{ marginBottom: 8 }}>
            <Columns3 size={15} /> {selected.length > 0 ? `${selected.length} prestataire(s) sélectionné(s) pour comparaison` : 'Sélectionnez jusqu’à 4 prestataires pour comparer'}
          </div>

          {loading ? <AgentSpinner label="Chargement des prestataires…" /> : null}
          {!loading && filteredProviders.length === 0 ? (
            <AgentEmpty
              title={tab === 'occupes' ? 'Aucun prestataire occupé' : 'Aucun prestataire disponible'}
              hint={tab === 'occupes' ? 'Les prestataires en mission apparaîtront ici.' : 'Les prestataires sans mission en cours apparaîtront ici.'}
            />
          ) : null}

          {!loading && filteredProviders.length > 0 ? (
            <div className="cp-table-wrap">
              <table className="cp-table ops-table">
                <thead>
                  <tr>
                    <th>Comparer</th>
                    <th>Prestataire</th>
                    <th>Compétences</th>
                    <th>Localisation</th>
                    <th>Expérience</th>
                    <th>Disponibilité</th>
                    <th>Missions</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProviders.map((p) => {
                    const mine = missionsByProvider.get(p.public_id) ?? [];
                    const active = mine.filter((m) => ACTIVE.includes(m.status)).length;
                    const done = mine.filter((m) => DONE.includes(m.status)).length;
                    return (
                      <tr key={p.public_id}>
                        <td data-label="Comparer">
                          <input
                            type="checkbox"
                            checked={selected.includes(p.public_id)}
                            onChange={() => toggleSelected(p.public_id)}
                            aria-label={`Comparer ${providerName(p)}`}
                          />
                        </td>
                        <td data-label="Prestataire">
                          <strong>{providerName(p)}</strong>
                          <div className="cp-hint">
                            {p.kyc_status === 'approved' ? 'KYC validé' : `KYC : ${p.kyc_status ?? 'non renseigné'}`}
                            {p.legal_name ? ` · ${p.legal_name}` : ''}
                          </div>
                        </td>
                        <td data-label="Compétences">{p.specialties || '—'}</td>
                        <td data-label="Localisation">{p.service_areas || [p.city, p.zone].filter(Boolean).join(' · ') || '—'}</td>
                        <td data-label="Expérience">{p.years_experience ? `${p.years_experience} an(s)` : '—'}</td>
                        <td data-label="Disponibilité">
                          <span className={`cp-badge cp-badge--${active === 0 ? 'success' : 'warning'}`}>
                            {active === 0 ? 'Disponible' : `Occupé (${active})`}
                          </span>
                          <div className="cp-hint">
                            Déclaré : {p.availability === 'busy' ? 'Partiellement disponible' : p.availability === 'unavailable' ? 'Indisponible' : 'Disponible'}
                          </div>
                        </td>
                        <td data-label="Missions">
                          <span className="ops-rating"><Star size={13} /> {done} terminée(s)</span>
                          <div className="cp-hint">{active} en cours</div>
                        </td>
                        <td data-label="Actions" className="ops-table__actions">
                          <div className="ops-actions-wrap">
                            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void openProfile(p.public_id)}>
                              Profil
                            </button>
                            <button
                              type="button"
                              className="cp-btn cp-btn--primary cp-btn--sm"
                              disabled={p.kyc_status !== 'approved'}
                              title={p.kyc_status === 'approved' ? 'Attribuer à une demande validée' : 'KYC du prestataire non validé (règle R1)'}
                              onClick={() => {
                                const target = assignable[0];
                                if (!target) {
                                  setError('Aucune demande validée en attente d’attribution.');
                                  return;
                                }
                                startAssignment(target);
                                setProviderChoice(p);
                              }}
                            >
                              <UserCheck size={14} /> Attribuer
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {selected.length > 0 ? (
            <section className="cp-card ops-compare">
              <div className="cp-card__head">
                <div><h2><Columns3 size={16} /> Comparaison des prestataires</h2><p>Compétences, localisation, expérience, disponibilité et missions antérieures.</p></div>
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setSelected([])}>
                  <X size={14} /> Fermer
                </button>
              </div>
              <div className="cp-card__body ops-compare__wrap">
                <table className="cp-table ops-truncate">
                  <thead>
                    <tr><th>Critère</th>{selected.map((id) => {
                      const p = eligibleProviders.find((row) => row.public_id === id);
                      return <th key={id}>{p ? providerName(p) : id}</th>;
                    })}</tr>
                  </thead>
                  <tbody>
                    <tr><td>Compétences</td>{selected.map((id) => <td key={id}>{eligibleProviders.find((p) => p.public_id === id)?.specialties || '—'}</td>)}</tr>
                    <tr><td>Localisation</td>{selected.map((id) => <td key={id}>{eligibleProviders.find((p) => p.public_id === id)?.service_areas || '—'}</td>)}</tr>
                    <tr><td>Expérience</td>{selected.map((id) => <td key={id}>{eligibleProviders.find((p) => p.public_id === id)?.years_experience ?? '—'} an(s)</td>)}</tr>
                    <tr><td>Disponibilité</td>{selected.map((id) => (
                      <td key={id}>{activeCount(id) === 0 ? 'Disponible' : `Occupé (${activeCount(id)})`}</td>
                    ))}</tr>
                    <tr><td>Missions terminées</td>{selected.map((id) => (
                      <td key={id}>{(missionsByProvider.get(id) ?? []).filter((m) => DONE.includes(m.status)).length}</td>
                    ))}</tr>
                    <tr><td>Décision</td>{selected.map((id) => {
                      const provider = eligibleProviders.find((p) => p.public_id === id);
                      return (
                        <td key={id}>
                          {provider ? (
                            <button
                              type="button"
                              className="cp-btn cp-btn--primary cp-btn--sm"
                              onClick={() => {
                                const target = assignable[0];
                                if (!target) { setError('Aucune demande validée en attente d’attribution.'); return; }
                                startAssignment(target);
                                setProviderChoice(provider);
                              }}
                            >
                              Retenir
                            </button>
                          ) : '—'}
                        </td>
                      );
                    })}</tr>
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      {tab === 'attribuer' ? (
        <>
          <div className="cp-toolbar ops-simple-toolbar">
            <span className="cp-hint"><UserCheck size={14} /> Dossiers validés par les opérations, sans prestataire affecté.</span>
          </div>
          {loading ? <AgentSpinner label="Chargement des missions à attribuer…" /> : null}
          {!loading && assignable.length === 0 ? (
            <AgentEmpty title="Aucune mission à attribuer" hint="Validez un dossier depuis « Demandes et dossiers »." />
          ) : null}
          {!loading && assignable.length > 0 ? (
            <div className="cp-table-wrap">
              <table className="cp-table ops-table">
                <thead>
                  <tr><th>Référence</th><th>Client</th><th>Objet</th><th>Secteur</th><th>Budget</th><th>Date</th><th style={{ textAlign: 'right' }}>Action</th></tr>
                </thead>
                <tbody>
                  {assignable.map((request) => (
                    <tr key={request.publicId}>
                      <td data-label="Référence"><strong>{request.reference}</strong></td>
                      <td data-label="Client">{`${request.clientFirstName ?? ''} ${request.clientLastName ?? ''}`.trim() || '—'}</td>
                      <td data-label="Objet">{request.title}</td>
                      <td data-label="Secteur">{request.categoryName || '—'}</td>
                      <td data-label="Budget">{formatFcfa(request.budgetFcfa)}</td>
                      <td data-label="Date">{formatDate(request.createdAt)}</td>
                      <td data-label="Action" className="ops-table__actions">
                        <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => startAssignment(request)}>
                          <Users size={14} /> Attribuer un prestataire
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : null}

      {tab === 'affectations' ? (
        <>
          <div className="cp-toolbar ops-filter-bar">
            <label className="cp-field ops-filter-search">
              <span>Recherche dans l’historique</span>
              <div className="ops-search-line">
                <input className="cp-input" style={{ width: '50%', maxWidth: '280px' }} placeholder="Mission, prestataire, client…" value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} />
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setHistorySearch(historySearch)}>
                  <Search size={14} /> Rechercher
                </button>
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setHistorySearch('')}>
                  <RotateCcw size={14} /> Réinitialiser
                </button>
              </div>
            </label>
            <div className="cp-toolbar__actions">
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate('/espace-operations/ordres')}>
                Ordres de mission <ArrowRight size={14} />
              </button>
            </div>
          </div>
          {loading ? <AgentSpinner label="Chargement de l’historique…" /> : null}
          {!loading && historyRows.length === 0 ? <AgentEmpty title="Aucune attribution" /> : null}
          {!loading && historyRows.length > 0 ? (
            <div className="cp-table-wrap">
              <table className="cp-table ops-table">
                <thead>
                  <tr><th>Mission</th><th>Prestataire</th><th>Client</th><th>Montant</th><th>Attribuée le</th><th>Statut</th><th style={{ textAlign: 'right' }}>Action</th></tr>
                </thead>
                <tbody>
                  {historyRows.map((mission) => (
                    <tr key={mission.publicId}>
                                                <td data-label="Mission"><strong>{mission.title || mission.publicId}</strong><div className="cp-hint">{mission.publicId} · {mission.requestReference || '—'}</div></td>
                      <td data-label="Prestataire">{`${mission.providerFirstName ?? ''} ${mission.providerLastName ?? ''}`.trim() || '—'}</td>
                      <td data-label="Client">{`${mission.clientFirstName ?? ''} ${mission.clientLastName ?? ''}`.trim() || '—'}</td>
                      <td data-label="Montant">{formatFcfa(mission.amount)}</td>
                      <td data-label="Attribuée le">{formatDate(mission.createdAt)}</td>
                      <td data-label="Statut"><StatusPill status={mission.status} label={statusLabel('mission', mission.status)} /></td>
                      <td data-label="Action" className="ops-table__actions">
                        <div className="ops-actions-wrap">
                          <button
                            type="button"
                            className="cp-btn cp-btn--ghost cp-btn--sm"
                            title="Consulter le dossier, la demande et la mission"
                            onClick={() => void openHistoryDetail(mission.publicId)}
                          >
                            <Eye size={14} /> Consulter
                          </button>
                          <button
                            type="button"
                            className="cp-btn cp-btn--secondary cp-btn--sm"
                            onClick={() => navigate(`/espace-operations/suivi-missions?mission=${encodeURIComponent(mission.publicId)}`)}
                          >
                            Suivre
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : null}

      {historyLoading ? <AgentSpinner label="Ouverture de la mission…" /> : null}
      {historyDetail ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setHistoryDetail(null); }}>
          <section className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Détail de l’attribution">
            <header className="cp-modal__head">
              <div><h2>{historyDetail.title || historyDetail.publicId}</h2><small>{historyDetail.publicId} · {historyDetail.requestReference || '—'}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setHistoryDetail(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="ops-meta">
                <div><span>Statut</span><strong>{statusLabel('mission', historyDetail.status)}</strong></div>
                <div><span>Client</span><strong>{`${historyDetail.clientFirstName ?? ''} ${historyDetail.clientLastName ?? ''}`.trim() || '—'}</strong></div>
                <div><span>Prestataire</span><strong>{`${historyDetail.providerFirstName ?? ''} ${historyDetail.providerLastName ?? ''}`.trim() || '—'}</strong></div>
                <div><span>Montant</span><strong>{formatFcfa(historyDetail.amount)}</strong></div>
                <div><span>Acompte</span><strong>{formatFcfa(historyDetail.depositAmount)}</strong></div>
                <div><span>Commission</span><strong>{historyDetail.commissionRatePct} %</strong></div>
                <div><span>Début</span><strong>{formatDate(historyDetail.startDate)}</strong></div>
                <div><span>Fin</span><strong>{formatDate(historyDetail.endDate)}</strong></div>
              </div>
              <h3>Mission attribuée</h3>
              <p className="ops-description">{historyDetail.description || historyDetail.title || '—'}</p>
              <p className="cp-hint">{historyDetail.location || 'Lieu non renseigné'} · attribuée le {formatDateTime(historyDetail.createdAt)}</p>
              <h3>Historique</h3>
              <ul className="ops-history">
                {(historyDetail.history ?? []).slice(-8).reverse().map((row) => (
                  <li key={row.id}>
                    <strong>{statusLabel('mission', row.toStatus)}</strong>
                    <small>{formatDateTime(row.createdAt)}</small>
                    {row.reason ? <p>{row.reason}</p> : null}
                  </li>
                ))}
              </ul>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setHistoryDetail(null)}>Fermer</button>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => { const id = historyDetail.publicId; setHistoryDetail(null); navigate(`/espace-operations/suivi-missions?mission=${encodeURIComponent(id)}`); }}>
                <ArrowRight size={14} /> Suivre la mission
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {profileLoading ? <AgentSpinner label="Chargement du profil…" /> : null}
      {profile ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setProfile(null); }}>
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Profil du prestataire">
            <header className="cp-modal__head">
              <div>
                <h2>{profile.businessName || `${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() || 'Prestataire'}</h2>
                <small>{profile.legalName || 'Profil professionnel'}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setProfile(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="ops-profile-badges">
                <span className={`cp-badge cp-badge--${profile.kycStatus === 'approved' ? 'success' : 'warning'}`}>
                  <BadgeCheck size={13} /> KYC : {profile.kycStatus ?? 'non renseigné'}
                </span>
                <span className="cp-badge cp-badge--neutral">{profile.yearsExperience ?? '—'} an(s) d’expérience</span>
                <span className={`cp-badge cp-badge--${profileMissions.filter((m) => ACTIVE.includes(m.status)).length === 0 ? 'success' : 'warning'}`}>
                  {profileMissions.filter((m) => ACTIVE.includes(m.status)).length === 0 ? 'Disponible' : 'Occupé'}
                </span>
                <span className="cp-badge cp-badge--neutral">
                  {profile.professional?.availability === 'busy'
                    ? 'Partiellement disponible'
                    : profile.professional?.availability === 'unavailable'
                      ? 'Indisponible'
                      : 'Disponible (déclaré)'}
                </span>
              </div>
              {profile.bio ? <p className="ops-description">{profile.bio}</p> : <p className="cp-hint">Présentation non renseignée.</p>}
              <h3>Compétences</h3>
              <div className="ops-chips">
                {profile.specialties.length === 0 ? <span className="cp-hint">Aucune spécialité déclarée.</span> : profile.specialties.map((s) => (
                  <span key={s.id} className="ops-chip">{s.sector ? `${s.sector} · ` : ''}{s.name}</span>
                ))}
              </div>
              <h3><MapPin size={14} /> Zones d’intervention</h3>
              <div className="ops-chips">
                {profile.serviceAreas.length === 0 ? <span className="cp-hint">Aucune zone déclarée.</span> : profile.serviceAreas.map((area) => (
                  <span key={area} className="ops-chip">{area}</span>
                ))}
              </div>
              <h3>Coordonnées de paiement (rémunérations)</h3>
              <div className="ops-chips">
                {profile.payoutMtnNumber ? <span className="ops-chip">MTN Money : {profile.payoutMtnNumber}</span> : null}
                {profile.payoutAirtelNumber ? <span className="ops-chip">Airtel Money : {profile.payoutAirtelNumber}</span> : null}
                {!profile.payoutMtnNumber && !profile.payoutAirtelNumber ? <span className="cp-hint">Aucun numéro déclaré par le prestataire.</span> : null}
              </div>
              <h3>Missions antérieures</h3>
              {profileMissions.length === 0 ? <p className="cp-hint">Aucune mission enregistrée.</p> : (
                <ul className="ops-history">
                  {profileMissions.slice(0, 6).map((mission) => (
                    <li key={mission.publicId}>
                      <strong>{mission.title || mission.publicId}</strong>
                      <small>{formatDateTime(mission.createdAt)} · {statusLabel('mission', mission.status)} · {formatFcfa(mission.amount)}</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setProfile(null)}>Fermer</button>
              <button
                type="button"
                className="cp-btn cp-btn--primary cp-btn--sm"
                onClick={() => {
                  const target = assignable[0];
                  const provider = eligibleProviders.find((p) => p.public_id === profile.publicId);
                  setProfile(null);
                  if (!target || !provider) { setError('Aucune demande validée en attente d’attribution.'); return; }
                  startAssignment(target);
                  setProviderChoice(provider);
                }}
              >
                <UserCheck size={14} /> Attribuer une mission
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {assignRequest && !providerChoice ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Choisir un prestataire">
            <header className="cp-modal__head">
              <div><h2>Choisir un prestataire</h2><small>{assignRequest.reference} · {assignRequest.title}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setAssignRequest(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="ops-search-line" style={{ marginBottom: 12 }}>
                <input className="cp-input" placeholder="Rechercher un prestataire compatible…" value={pickerSearch} onChange={(e) => setPickerSearch(e.target.value)} />
              </div>
              <div className="cp-table-wrap">
                <table className="cp-table ops-truncate">
                  <thead><tr><th>Prestataire</th><th>Compétences</th><th>Localisation</th><th>Charge</th><th /></tr></thead>
                  <tbody>
                    {pickerProviders.map((p) => {
                      const active = activeCount(p.public_id);
                      return (
                        <tr key={p.public_id}>
                          <td><strong>{providerName(p)}</strong><div className="cp-hint">{p.years_experience ?? '—'} an(s)</div></td>
                          <td>{p.specialties || '—'}</td>
                          <td>{p.service_areas || p.city || '—'}</td>
                          <td><span className={`cp-badge cp-badge--${active === 0 ? 'success' : 'warning'}`}>{active === 0 ? 'Disponible' : `${active} en cours`}</span></td>
                          <td className="ops-table__actions">
                            <div className="ops-actions-wrap">
                              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => void openProfile(p.public_id)}>Profil</button>
                              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setProviderChoice(p)}>Choisir</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {assignRequest && providerChoice ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Créer la mission">
            <header className="cp-modal__head">
              <div>
                <h2>Créer l’ordre de mission</h2>
                <small>{providerName(providerChoice)} · {assignRequest.reference}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setProviderChoice(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="ops-form-grid">
                <label className="cp-field"><span>Montant de la mission (FCFA)</span><input className="cp-input" type="number" min={1} value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: Number(e.target.value) }))} /></label>
                <label className="cp-field"><span>Commission (%)</span><select className="cp-select" value={form.commissionRatePct} onChange={(e) => setForm((f) => ({ ...f, commissionRatePct: Number(e.target.value) }))}>{[5, 10, 15, 20, 25, 30].map((rate) => <option key={rate} value={rate}>{rate} %</option>)}</select></label>
                <label className="cp-field"><span>Acompte (%)</span><input className="cp-input" type="number" min={0} max={100} value={form.depositPct} onChange={(e) => setForm((f) => ({ ...f, depositPct: Number(e.target.value) }))} /></label>
                <label className="cp-field"><span>Début</span><input className="cp-input" type="date" min={today} value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} /></label>
                <label className="cp-field"><span>Fin</span><input className="cp-input" type="date" min={today} value={form.endDate} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))} /></label>
              </div>
              {missionDateError ? <div className="cp-alert cp-alert--warning" style={{ marginTop: 10 }}>{missionDateError}</div> : null}
              <div className="cp-alert cp-alert--info" style={{ marginTop: 12 }}>
                Le prestataire doit avoir un KYC validé (règle R1). L’ordre sera à préparer puis à signer depuis « Validation des ordres de mission ».
              </div>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setProviderChoice(null)}>Retour</button>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy || Boolean(missionDateError)} onClick={() => void createMission()}>
                <Send size={14} /> {busy ? 'Création…' : 'Créer et attribuer'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}
