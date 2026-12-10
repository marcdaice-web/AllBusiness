// Suivi des missions — responsable des opérations.
// Cinq sections réelles (autorisées, démarrées, terminées, en retard,
// suspendues) avec recherche, filtres statut/prestataire/période et actions
// opérationnelles : progression, rapports, contact prestataire, incidents.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  FileText,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  missionsApi,
  supportApi,
  type ConversationItem,
  type MissionDetail,
  type SupportTicket,
} from '../../api/endpoints';
import { formatDate, formatDateTime, formatFcfa, statusLabel } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentPageHead, AgentSpinner, StatusPill } from '../agent-centre-appel/agent-ui';

type Section = 'autorisees' | 'demarrees' | 'terminees' | 'retard' | 'suspendues';

const SECTION_LABELS: Record<Section, string> = {
  autorisees: 'Missions autorisées',
  demarrees: 'Missions démarrées',
  terminees: 'Missions terminées',
  retard: 'Missions en retard',
  suspendues: 'Missions suspendues',
};

const STARTED = ['in_progress', 'evidence_submitted', 'awaiting_client_confirmation'];
const DONE = ['completed', 'closed'];
const AUTHORIZED = ['order_sent', 'accepted', 'deposit_pending'];

const PROGRESS: Record<string, number> = {
  draft_order: 5,
  order_sent: 15,
  accepted: 30,
  deposit_pending: 35,
  in_progress: 60,
  on_hold: 45,
  evidence_submitted: 85,
  awaiting_client_confirmation: 92,
  completed: 100,
  closed: 100,
  cancelled: 0,
  refused: 0,
};

function asList<T>(res: { items: T[] } | T[] | null): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

function isLate(mission: MissionDetail): boolean {
  if (!mission.endDate) return false;
  if (DONE.includes(mission.status) || mission.status === 'cancelled' || mission.status === 'refused') return false;
  return new Date(mission.endDate).getTime() < Date.now();
}

function nameOf(first?: string | null, last?: string | null): string {
  return `${first ?? ''} ${last ?? ''}`.trim() || '—';
}

export function OpsSupervisionPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [section, setSection] = useState<Section>('autorisees');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useAutoDismiss(error, setError);
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [period, setPeriod] = useState('all');

  const [active, setActive] = useState<MissionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [intervention, setIntervention] = useState<'hold' | 'resume' | 'close' | 'cancel' | null>(null);
  const [reason, setReason] = useState('');
  const [contactOpen, setContactOpen] = useState<MissionDetail | null>(null);
  const [contactBody, setContactBody] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [missionRes, ticketRes] = await Promise.all([
        missionsApi.list({ scope: 'all', page: 1, pageSize: 100 }),
        supportApi.tickets({ scope: 'all', pageSize: 100 }).catch(() => null),
      ]);
      setMissions(asList(missionRes));
      setTickets(asList(ticketRes));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Missions indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const providers = useMemo(
    () => Array.from(new Set(
      missions
        .map((mission) => nameOf(mission.providerFirstName, mission.providerLastName))
        .filter((value) => value !== '—'),
    )).sort((a, b) => a.localeCompare(b, 'fr')),
    [missions],
  );

  const inSection = useCallback((mission: MissionDetail, key: Section): boolean => {
    if (key === 'autorisees') return AUTHORIZED.includes(mission.status);
    if (key === 'demarrees') return STARTED.includes(mission.status);
    if (key === 'terminees') return DONE.includes(mission.status);
    if (key === 'suspendues') return mission.status === 'on_hold' || mission.status === 'cancelled';
    return isLate(mission);
  }, []);

  const counts = useMemo(() => {
    const result = {} as Record<Section, number>;
    for (const key of Object.keys(SECTION_LABELS) as Section[]) {
      result[key] = missions.filter((mission) => inSection(mission, key)).length;
    }
    return result;
  }, [missions, inSection]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const cutoff = period === 'all'
      ? null
      : (() => { const date = new Date(); date.setDate(date.getDate() - Number(period)); return date; })();
    return missions
      .filter((mission) => inSection(mission, section))
      .filter((mission) => !statusFilter || mission.status === statusFilter)
      .filter((mission) => !providerFilter || nameOf(mission.providerFirstName, mission.providerLastName) === providerFilter)
      .filter((mission) => !cutoff || !mission.createdAt || new Date(mission.createdAt) >= cutoff)
      .filter((mission) => !term || [mission.publicId, mission.title, mission.clientFirstName, mission.clientLastName, mission.providerFirstName, mission.providerLastName, mission.location]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)));
  }, [missions, inSection, section, statusFilter, providerFilter, period, search]);

  const open = useCallback(async (publicId: string) => {
    setDetailLoading(true);
    setError('');
    try {
      setActive(await missionsApi.get(publicId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Mission indisponible.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Ouverture directe depuis l'historique des attributions ou une autre rubrique.
  useEffect(() => {
    if (loading) return;
    const target = params.get('mission');
    if (!target) return;
    const mission = missions.find((row) => row.publicId === target);
    if (mission) {
      const match = (Object.keys(SECTION_LABELS) as Section[]).find((key) => inSection(mission, key));
      if (match) setSection(match);
      setSearchInput(mission.publicId);
      setSearch(mission.publicId);
      void open(mission.publicId);
    }
    const next = new URLSearchParams(params);
    next.delete('mission');
    setParams(next, { replace: true });
  }, [loading, missions, params, setParams, inSection, open]);

  const requestReport = async (mission: MissionDetail) => {
    setError('');
    try {
      const conversations = await supportApi.conversations();
      const existing = conversations.find((c) => c.missionPublicId === mission.publicId);
      const body = `Compte rendu demandé par les opérations sur la mission ${mission.publicId}. Précisez l’avancement, les difficultés et la date de fin prévue.`;
      if (existing) {
        await supportApi.postMessage(existing.publicId, { body });
      } else {
        await supportApi.createConversation({
          subject: `Compte rendu — mission ${mission.publicId}`,
          missionPublicId: mission.publicId,
          initialMessage: body,
          includeSupportAgent: true,
        });
      }
      setNotice('Demande de compte rendu envoyée au prestataire et au client.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demande de compte rendu impossible.');
    }
  };

  const contactProvider = async () => {
    if (!contactOpen || contactBody.trim().length < 5) {
      setError('Rédigez un message de 5 caractères minimum.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const conversations: ConversationItem[] = await supportApi.conversations();
      const existing = conversations.find((c) => c.missionPublicId === contactOpen.publicId);
      if (existing) await supportApi.postMessage(existing.publicId, { body: contactBody.trim() });
      else {
        await supportApi.createConversation({
          subject: `Message des opérations — mission ${contactOpen.publicId}`,
          missionPublicId: contactOpen.publicId,
          initialMessage: contactBody.trim(),
          includeSupportAgent: true,
        });
      }
      setNotice('Message envoyé au prestataire dans la messagerie de la mission.');
      setContactOpen(null);
      setContactBody('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Message impossible à envoyer.');
    } finally {
      setBusy(false);
    }
  };

  const applyIntervention = async () => {
    if (!active || !intervention) return;
    if ((intervention === 'hold' || intervention === 'close' || intervention === 'cancel') && reason.trim().length < 5) {
      setError('Un motif de 5 caractères minimum est obligatoire.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const status = intervention === 'hold' ? 'on_hold' : intervention === 'resume' ? 'in_progress' : intervention === 'close' ? 'closed' : 'cancelled';
      await missionsApi.changeStatus(active.publicId, status, reason.trim() || undefined);
      setNotice(
        intervention === 'hold' ? 'Mission suspendue : décision consignée et interlocuteurs informés.'
          : intervention === 'resume' ? 'Mission reprise.'
            : intervention === 'close' ? 'Mission clôturée.'
              : 'Mission annulée.',
      );
      setIntervention(null);
      setReason('');
      setActive(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Intervention impossible.');
    } finally {
      setBusy(false);
    }
  };

  const openIncidents = (mission: MissionDetail) => {
    navigate(`/espace-operations/incidents?mission=${encodeURIComponent(mission.publicId)}`);
  };

  const incidentCount = (publicId: string) => tickets.filter((ticket) => ticket.missionPublicId === publicId).length;

  return (
    <>
      <AgentPageHead title="Suivi des missions" />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <div className="ops-step-badges ops-suivi-badges--5" role="tablist" aria-label="Sections des missions">
        {(['autorisees', 'terminees', 'demarrees', 'retard', 'suspendues'] as Section[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={section === key}
            className={"cpb-step-badge cpb-step-badge--" + (key === 'autorisees' ? 'success' : key === 'demarrees' ? 'info' : key === 'terminees' ? 'success' : key === 'retard' ? 'danger' : 'warning') + (section === key ? ' is-active' : '')}
            style={{ cursor: 'pointer' }}
            onClick={() => setSection(key)}
          >
            <span className="cpb-step-badge__icon">
              {key === 'autorisees' ? <CheckCircle2 size={15} /> : key === 'demarrees' ? <PlayCircle size={15} /> : key === 'terminees' ? <CheckCircle2 size={15} /> : key === 'retard' ? <AlertTriangle size={15} /> : <PauseCircle size={15} />}
            </span>
            <span className="cpb-step-badge__text">
              <strong>{counts[key]}</strong>
              <small>{SECTION_LABELS[key].replace('Missions ', '')}</small>
            </span>
          </button>
        ))}
      </div>

      <div className="cp-toolbar ops-filter-bar ops-filter-bar--inline">
        <label className="cp-field ops-filter-search">
          <span>Recherche</span>
          <div className="ops-search-line">
            <input
              className="cp-input"
              placeholder="Référence, client, prestataire, lieu…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') setSearch(searchInput); }}
            />
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setSearch(searchInput)}>
              <Search size={14} /> Rechercher
            </button>
            <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setSearchInput(''); setSearch(''); setStatusFilter(''); setProviderFilter(''); setPeriod('all'); }}>
              <RotateCcw size={14} /> Réinitialiser
            </button>
          </div>
        </label>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Tous les statuts</option>
            <option value="order_sent">Ordre envoyé</option>
            <option value="accepted">Acceptée</option>
            <option value="deposit_pending">Acompte attendu</option>
            <option value="in_progress">En cours</option>
            <option value="on_hold">Suspendue</option>
            <option value="evidence_submitted">Preuves déposées</option>
            <option value="awaiting_client_confirmation">Attente confirmation client</option>
            <option value="completed">Terminée</option>
            <option value="closed">Clôturée</option>
            <option value="cancelled">Annulée</option>
            <option value="refused">Refusée</option>
          </select>
        </label>
        <label className="cp-field">
          <span>Prestataire</span>
          <select className="cp-select" value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)}>
            <option value="">Tous les prestataires</option>
            {providers.map((provider) => <option key={provider} value={provider}>{provider}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Période</span>
          <select className="cp-select" value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="all">Toutes les périodes</option>
            <option value="7">7 derniers jours</option>
            <option value="30">30 derniers jours</option>
            <option value="90">90 derniers jours</option>
          </select>
        </label>
      </div>

      {loading ? <AgentSpinner label="Chargement des missions…" /> : null}
      {!loading && missions.length === 0 ? <AgentEmpty title="Aucune mission" hint="Les missions attribuées apparaîtront ici." /> : null}
      {!loading && missions.length > 0 && rows.length === 0 ? <AgentNoResult /> : null}

      {!loading && rows.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table ops-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Client</th>
                <th>Prestataire</th>
                <th>Démarrage</th>
                <th>Échéance</th>
                <th>Progression</th>
                <th>Statut</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((mission) => {
                const progress = PROGRESS[mission.status] ?? 0;
                const late = isLate(mission);
                return (
                  <tr key={mission.publicId}>
                    <td data-label="Référence">
                      <strong>{mission.publicId}</strong>
                      <div className="cp-hint">{mission.title || '—'}</div>
                    </td>
                    <td data-label="Client">{nameOf(mission.clientFirstName, mission.clientLastName)}</td>
                    <td data-label="Prestataire">{nameOf(mission.providerFirstName, mission.providerLastName)}</td>
                    <td data-label="Démarrage">{formatDate(mission.startDate)}</td>
                    <td data-label="Échéance">
                      <span className={late ? 'ops-late' : undefined}>{formatDate(mission.endDate)}</span>
                      {late ? <div className="cp-hint ops-late">En retard</div> : null}
                    </td>
                    <td data-label="Progression">
                      <div className="ops-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                        <span style={{ width: `${progress}%` }} />
                      </div>
                      <small className="cp-hint">{progress} %</small>
                    </td>
                    <td data-label="Statut"><StatusPill status={mission.status} label={statusLabel('mission', mission.status)} /></td>
                    <td data-label="Actions" className="ops-table__actions">
                      <div className="ops-actions-wrap">
                        <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void open(mission.publicId)}>
                          <FileText size={14} /> Consulter
                        </button>
                        <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => void open(mission.publicId)}>
                          Progression
                        </button>
                        <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => void requestReport(mission)}>
                          <MessageSquare size={14} /> Rapports
                        </button>
                        <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setContactOpen(mission); setContactBody(''); }}>
                          Contacter
                        </button>
                        <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => openIncidents(mission)}>
                          <AlertTriangle size={14} /> Incidents ({incidentCount(mission.publicId)})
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

      {detailLoading ? <AgentSpinner label="Ouverture de la mission…" /> : null}

      {active && !intervention ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setActive(null); }}>
          <section className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Détail de la mission">
            <header className="cp-modal__head">
              <div><h2>{active.title || active.publicId}</h2><small>{active.publicId} · {nameOf(active.providerFirstName, active.providerLastName)}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setActive(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="ops-meta">
                <div><span>Statut</span><StatusPill status={active.status} label={statusLabel('mission', active.status)} /></div>
                <div><span>Client</span><strong>{nameOf(active.clientFirstName, active.clientLastName)}</strong></div>
                <div><span>Prestataire</span><strong>{nameOf(active.providerFirstName, active.providerLastName)}</strong></div>
                <div><span>Montant</span><strong>{formatFcfa(active.amount)}</strong></div>
                <div><span>Acompte</span><strong>{formatFcfa(active.depositAmount)}</strong></div>
                <div><span>Lieu</span><strong>{active.location || '—'}</strong></div>
                <div><span>Début</span><strong>{formatDate(active.startDate)}</strong></div>
                <div><span>Fin</span><strong>{formatDate(active.endDate)}</strong></div>
              </div>

              <h3><ClipboardList size={14} /> Progression et rapports</h3>
              <div className="ops-progress ops-progress--lg" role="progressbar" aria-valuenow={PROGRESS[active.status] ?? 0} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${PROGRESS[active.status] ?? 0}%` }} />
              </div>
              {(active.evidences ?? []).length === 0 ? <p className="cp-hint">Aucun justificatif déposé.</p> : (
                <ul className="ops-docs">
                  {(active.evidences ?? []).map((proof, index) => (
                    <li key={`${proof.kind}-${index}`}>
                      <FileText size={15} />
                      <span>{proof.kind === 'end_proof' ? 'Preuve de fin' : proof.kind === 'issue' ? 'Incident signalé' : 'Avancement'}</span>
                      <small>{formatDateTime(proof.createdAt)}</small>
                      {proof.note ? <em>{proof.note}</em> : null}
                    </li>
                  ))}
                </ul>
              )}

              <h3>Historique du statut</h3>
              <ul className="ops-history">
                {(active.history ?? []).slice(-8).reverse().map((row) => (
                  <li key={row.id}>
                    <strong>{statusLabel('mission', row.toStatus)}</strong>
                    <small>{formatDateTime(row.createdAt)}</small>
                    {row.reason ? <p>{row.reason}</p> : null}
                  </li>
                ))}
              </ul>
            </div>
            <footer className="cp-modal__foot">
              <div className="ops-actions-wrap">
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => void requestReport(active)}>
                  <Send size={14} /> Demander un rapport
                </button>
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setContactOpen(active); setContactBody(''); }}>
                  <MessageSquare size={14} /> Contacter le prestataire
                </button>
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => openIncidents(active)}>
                  <AlertTriangle size={14} /> Incidents associés
                </button>
                {['in_progress', 'accepted', 'deposit_pending', 'order_sent', 'evidence_submitted'].includes(active.status) ? (
                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setIntervention('hold'); setReason(''); }}>
                    <PauseCircle size={14} /> Suspendre
                  </button>
                ) : null}
                {active.status === 'on_hold' ? (
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => { setIntervention('resume'); setReason(''); }}>
                    <PlayCircle size={14} /> Reprendre
                  </button>
                ) : null}
                {!['closed', 'cancelled', 'refused'].includes(active.status) ? (
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => { setIntervention('close'); setReason(''); }}>
                    <CheckCircle2 size={14} /> Clôturer
                  </button>
                ) : null}
                {!['closed', 'cancelled', 'refused'].includes(active.status) ? (
                  <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => { setIntervention('cancel'); setReason(''); }}>
                    <XCircle size={14} /> Annuler
                  </button>
                ) : null}
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setActive(null)}>Fermer</button>
              </div>
            </footer>
          </section>
        </div>
      ) : null}

      {active && intervention ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Intervention sur la mission">
            <header className="cp-modal__head">
              <div>
                <h2>
                  {intervention === 'hold' ? 'Suspendre la mission' : intervention === 'resume' ? 'Reprendre la mission' : intervention === 'close' ? 'Clôturer la mission' : 'Annuler la mission'}
                </h2>
                <small>{active.publicId}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => { setIntervention(null); setReason(''); }} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              {intervention !== 'resume' ? (
                <label className="cp-field">
                  <span>Motif (obligatoire)</span>
                  <textarea className="cp-textarea" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Expliquez la situation…" />
                </label>
              ) : (
                <p className="cp-hint">La mission reprendra son exécution. Le prestataire et le client sont informés.</p>
              )}
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setIntervention(null); setReason(''); }}>Retour</button>
              <button type="button" className={`cp-btn ${intervention === 'cancel' ? 'cp-btn--danger' : 'cp-btn--primary'} cp-btn--sm`} disabled={busy} onClick={() => void applyIntervention()}>
                {busy ? 'Enregistrement…' : 'Confirmer'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {contactOpen ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Contacter le prestataire">
            <header className="cp-modal__head">
              <div><h2>Contacter le prestataire</h2><small>{contactOpen.publicId} · {nameOf(contactOpen.providerFirstName, contactOpen.providerLastName)}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setContactOpen(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <label className="cp-field">
                <span>Message envoyé dans la messagerie de la mission</span>
                <textarea className="cp-textarea" rows={5} value={contactBody} onChange={(e) => setContactBody(e.target.value)} placeholder="Votre message au prestataire…" />
              </label>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setContactOpen(null)}>Annuler</button>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy || contactBody.trim().length < 5} onClick={() => void contactProvider()}>
                <Send size={14} /> {busy ? 'Envoi…' : 'Envoyer'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}
