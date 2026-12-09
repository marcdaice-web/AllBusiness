// Incidents et assistance — responsable des opérations.
// Un incident est un signalement rattaché à une mission (prestataire, client ou
// agent). Le responsable échange, suspend, réaffecte, résout puis clôture.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Search,
  Send,
  UserCheck,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  missionsApi,
  providersApi,
  supportApi,
  type ConversationItem,
  type ConversationMessage,
  type MissionDetail,
  type ProviderRow,
  type SupportTicket,
} from '../../api/endpoints';
import { formatDate, formatDateTime, statusLabel } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentPageHead, AgentSpinner, StatusPill } from '../agent-centre-appel/agent-ui';

type IncidentStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

const STATUS_META: Record<IncidentStatus, { label: string; tone: string }> = {
  open: { label: 'Signalé', tone: 'warning' },
  in_progress: { label: 'En cours de traitement', tone: 'info' },
  resolved: { label: 'Résolu', tone: 'success' },
  closed: { label: 'Clôturé', tone: 'neutral' },
};

const PRIORITY_LABEL: Record<string, string> = {
  urgent: 'Urgente',
  high: 'Haute',
  normal: 'Normale',
  low: 'Basse',
};

function asList<T>(res: { items: T[] } | T[] | null): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

function statusOf(ticket: SupportTicket): IncidentStatus {
  if (ticket.status === 'in_progress' || ticket.status === 'resolved' || ticket.status === 'closed') return ticket.status;
  return 'open';
}

function ticketRef(ticket: SupportTicket): string {
  return ticket.reference || ticket.publicId || '—';
}

export function OpsIncidentsPage() {
  const [params] = useSearchParams();
  const missionFilter = params.get('mission') ?? '';
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [providerChoice, setProviderChoice] = useState<string>('');
  const [reassignReason, setReassignReason] = useState('');
  const [providerSearch, setProviderSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useAutoDismiss(error, setError);
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [active, setActive] = useState<SupportTicket | null>(null);
  const [mission, setMission] = useState<MissionDetail | null>(null);
  const [conversation, setConversation] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reply, setReply] = useState('');
  const [action, setAction] = useState<'reply' | 'internal' | 'precision' | 'suspend' | 'resolve' | 'close' | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, missionRes, providerRes] = await Promise.all([
        supportApi.tickets({ scope: 'all', pageSize: 100 }),
        missionsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null),
        providersApi.list({}).catch(() => null),
      ]);
      setTickets(asList(res));
      setMissions(asList(missionRes));
      setProviders(providerRes?.items ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les incidents sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Un incident est un signalement rattaché à une mission ; les réclamations
  // sans mission restent dans la rubrique dédiée.
  const incidents = useMemo(() => tickets.filter((t) => Boolean(t.missionPublicId)), [tickets]);

  const providerByMission = useMemo(() => {
    const map = new Map<string, string>();
    for (const mission of missions) {
      map.set(
        mission.publicId,
        `${mission.providerFirstName ?? ''} ${mission.providerLastName ?? ''}`.trim() || '—',
      );
    }
    return map;
  }, [missions]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return incidents.filter((t) => {
      if (missionFilter && t.missionPublicId !== missionFilter) return false;
      if (statusFilter && statusOf(t) !== statusFilter) return false;
      if (!term) return true;
      return [t.reference, t.publicId, t.subject, t.clientName, t.missionTitle, t.missionPublicId]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [incidents, search, statusFilter, missionFilter]);

  const open = useCallback(async (ticket: SupportTicket) => {
    setActive(ticket);
    setMission(null);
    setConversation(null);
    setMessages([]);
    setReply('');
    setAction(null);
    setDetailLoading(true);
    setError('');
    try {
      const [missionDetail, conversations] = await Promise.all([
        ticket.missionPublicId ? missionsApi.get(ticket.missionPublicId).catch(() => null) : Promise.resolve(null),
        supportApi.conversations().catch(() => [] as ConversationItem[]),
      ]);
      setMission(missionDetail);
      const related = (conversations ?? []).find((c) => c.missionPublicId === ticket.missionPublicId) ?? null;
      setConversation(related);
      if (related) setMessages(await supportApi.messages(related.publicId).catch(() => []));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Détail de l’incident indisponible.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const refreshMessages = async (conversationPublicId: string) => {
    setMessages(await supportApi.messages(conversationPublicId).catch(() => []));
    const conversations = await supportApi.conversations().catch(() => [] as ConversationItem[]);
    setConversation((conversations ?? []).find((c) => c.publicId === conversationPublicId) ?? null);
  };

  const ensureConversation = async (subject: string, initialMessage?: string, internal = false) => {
    if (!active?.missionPublicId) throw new Error('Mission non rattachée');
    if (conversation) {
      if (initialMessage) await supportApi.postMessage(conversation.publicId, { body: initialMessage, internal });
      return conversation.publicId;
    }
    const created = await supportApi.createConversation({
      subject,
      missionPublicId: active.missionPublicId,
      ...(initialMessage ? { initialMessage } : {}),
      includeSupportAgent: true,
    });
    return created.publicId;
  };

  const send = async () => {
    if (!active || !action || reply.trim().length < 2) return;
    if ((action === 'suspend' || action === 'close') && reply.trim().length < 5) {
      setError('Un motif de 5 caractères minimum est obligatoire pour cette action.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const subject = `Incident ${ticketRef(active)} · ${active.subject}`;
      if (action === 'reply' || action === 'precision') {
        const conversationId = await ensureConversation(subject, reply.trim());
        await supportApi.updateTicket(ticketRef(active), { status: 'in_progress' });
        await refreshMessages(conversationId);
        setNotice(action === 'precision' ? 'Demande de précisions envoyée et incident marqué en cours de traitement.' : 'Réponse envoyée.');
      } else if (action === 'internal') {
        const conversationId = await ensureConversation(subject, reply.trim(), true);
        await refreshMessages(conversationId);
        setNotice('Note interne enregistrée. Elle n’est pas visible par les interlocuteurs externes.');
      } else if (action === 'suspend') {
        if (!active.missionPublicId) throw new Error('Mission non rattachée');
        await missionsApi.changeStatus(active.missionPublicId, 'on_hold', reply.trim());
        await supportApi.updateTicket(ticketRef(active), { status: 'in_progress', resolution: `Mission suspendue : ${reply.trim()}` });
        await ensureConversation(subject, `Mission suspendue : ${reply.trim()}`);
        setNotice('Mission suspendue et décision consignée dans l’échange.');
        setMission(await missionsApi.get(active.missionPublicId).catch(() => mission));
      } else if (action === 'resolve') {
        if (active.missionPublicId && mission?.status === 'on_hold') {
          await missionsApi.changeStatus(active.missionPublicId, 'in_progress', reply.trim() || 'Incident résolu : reprise de la mission.');
        }
        await supportApi.updateTicket(ticketRef(active), { status: 'resolved', resolution: reply.trim() || 'Incident résolu.' });
        await ensureConversation(subject, reply.trim() || 'Incident résolu.');
        setNotice('Incident marqué résolu : la mission suspendue a repris automatiquement.');
      } else if (action === 'close') {
        await supportApi.updateTicket(ticketRef(active), { status: 'closed', resolution: reply.trim() });
        setNotice('Incident clôturé. L’historique reste consultable.');
      }
      setAction(null);
      setReply('');
      await load();
      if (active) await open(active);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'L’action n’a pas pu être enregistrée.');
    } finally {
      setBusy(false);
    }
  };

  const reassign = async () => {
    if (!active?.missionPublicId || !providerChoice) return;
    setBusy(true);
    setError('');
    try {
      const res = await missionsApi.reassignProvider(active.missionPublicId, providerChoice, reassignReason.trim() || undefined);
      setNotice(`Mission réaffectée à ${res.providerName}. Le nouveau prestataire doit signer l’ordre.`);
      setReassignOpen(false);
      setProviderChoice('');
      setReassignReason('');
      await load();
      if (active) await open(active);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Réaffectation impossible.');
    } finally {
      setBusy(false);
    }
  };

  const actionTitle = action === 'reply'
    ? 'Répondre à l’incident'
    : action === 'internal'
      ? 'Ajouter une note interne'
      : action === 'precision'
        ? 'Demander des précisions'
        : action === 'suspend'
          ? 'Suspendre la mission'
          : action === 'resolve'
            ? 'Marquer l’incident comme résolu'
            : action === 'close'
              ? 'Clôturer l’incident'
              : '';

  return (
    <>
      <AgentPageHead title="Incidents et assistance" />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <div className="cp-toolbar ops-filter-bar">
        <label className="cp-field ops-filter-search">
          <span>Recherche</span>
          <div className="ops-search-line">
            <input
              className="cp-input"
              placeholder="Référence, mission, prestataire…"
              value={searchInput}
              onChange={(e) => setSearchInput((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => { if (e.key === 'Enter') setSearch((e.target as HTMLInputElement).value); }}
            />
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setSearch(searchInput)}>
              <Search size={14} /> Rechercher
            </button>
            <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setSearchInput(''); setSearch(''); setStatusFilter(''); }}>
              <RotateCcw size={14} /> Réinitialiser
            </button>
          </div>
        </label>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={statusFilter} onChange={(e) => setStatusFilter((e.target as HTMLSelectElement).value)}>
            <option value="">Tous les statuts</option>
            <option value="open">Signalé</option>
            <option value="in_progress">En cours de traitement</option>
            <option value="resolved">Résolu</option>
            <option value="closed">Clôturé</option>
          </select>
        </label>
      </div>

      {missionFilter ? (
        <div className="cp-alert cp-alert--info">
          Filtre actif : incidents de la mission {missionFilter}. <a href="/espace-operations/incidents">Afficher tous les incidents</a>
        </div>
      ) : null}
      {loading ? <AgentSpinner label="Chargement des incidents…" /> : null}
      {!loading && incidents.length === 0 ? (
        <AgentEmpty title="Aucun incident signalé" hint="Les signalements rattachés à une mission apparaîtront ici." />
      ) : null}
      {!loading && incidents.length > 0 && rows.length === 0 ? <AgentNoResult /> : null}

      {!loading && rows.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table ops-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Mission concernée</th>
                <th>Prestataire</th>
                <th>Motif</th>
                <th>Date</th>
                <th>Statut</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((ticket) => {
                const status = statusOf(ticket);
                return (
                  <tr key={ticket.reference || ticket.publicId}>
                    <td data-label="Référence"><strong>{ticketRef(ticket)}</strong><div className="cp-hint">{PRIORITY_LABEL[ticket.priority ?? 'normal']}</div></td>
                    <td data-label="Mission">{ticket.missionTitle || ticket.missionPublicId || '—'}</td>
                    <td data-label="Prestataire">{ticket.missionPublicId ? providerByMission.get(ticket.missionPublicId) ?? '—' : '—'}</td>
                    <td data-label="Motif">{ticket.subject}</td>
                    <td data-label="Date">{formatDate(ticket.createdAt)}</td>
                    <td data-label="Statut"><span className={`cp-badge cp-badge--${STATUS_META[status].tone}`}>{STATUS_META[status].label}</span></td>
                    <td data-label="Actions" className="ops-table__actions">
                      <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void open(ticket)}>
                        Consulter
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {detailLoading ? <AgentSpinner label="Ouverture de l’incident…" /> : null}

      {active ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setActive(null); }}>
          <section className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Incident">
            <header className="cp-modal__head">
              <div>
                <h2>{active.subject}</h2>
                <small>{ticketRef(active)} · {STATUS_META[statusOf(active)].label} · {formatDateTime(active.createdAt)}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setActive(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body ops-dossier-body">
              <div className="ops-dossier-grid">
                <div className="ops-dossier-main">
                  <div className="ops-meta">
                    <div><span>Statut</span><span className={`cp-badge cp-badge--${STATUS_META[statusOf(active)].tone}`}>{STATUS_META[statusOf(active)].label}</span></div>
                    <div><span>Priorité</span><strong>{PRIORITY_LABEL[active.priority ?? 'normal']}</strong></div>
                    <div><span>Signalé par</span><strong>{active.clientName || '—'}</strong></div>
                    <div><span>Mission</span><strong>{active.missionTitle || active.missionPublicId || '—'}</strong></div>
                    <div><span>Prestataire</span><strong>{`${mission?.providerFirstName ?? ''} ${mission?.providerLastName ?? ''}`.trim() || '—'}</strong></div>
                    <div><span>Statut mission</span>{mission ? <StatusPill status={mission.status} label={statusLabel('mission', mission.status)} /> : <strong>—</strong>}</div>
                    <div><span>Client</span><strong>{`${mission?.clientFirstName ?? ''} ${mission?.clientLastName ?? ''}`.trim() || '—'}</strong></div>
                    <div><span>Démarrage</span><strong>{mission?.startDate ? formatDate(mission.startDate) : '—'}</strong></div>
                  </div>

                  <h3>Description du signalement</h3>
                  <p className="ops-description">{active.description || 'Description non renseignée.'}</p>

                  {active.resolution ? (
                    <>
                      <h3>Dernière décision</h3>
                      <p className="ops-description">{active.resolution}</p>
                    </>
                  ) : null}

                  <h3><MessageSquare size={14} /> Historique des échanges</h3>
                  {messages.length === 0 ? (
                    <p className="cp-hint">Aucun échange enregistré. Répondez pour ouvrir la conversation.</p>
                  ) : (
                    <ul className="ops-thread">
                      {messages.map((message) => (
                        <li key={message.id} className={message.isInternal ? 'is-internal' : ''}>
                          <div className="ops-thread__head">
                            <strong>{`${message.senderFirstName ?? ''} ${message.senderLastName ?? ''}`.trim() || 'Intervenant'}</strong>
                            <small>{formatDateTime(message.createdAt)}{message.isInternal ? ' · note interne' : ''}</small>
                          </div>
                          <p>{message.body}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <aside className="ops-dossier-side">
                  <h3>Actions sur l’incident</h3>
                  <div className="ops-decisions">
                    <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => { setAction('reply'); setReply(''); }}>
                      <Send size={14} /> Répondre
                    </button>
                    <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => { setAction('precision'); setReply(''); }}>
                      Demander des précisions
                    </button>
                    <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setAction('internal'); setReply(''); }}>
                      <MessageSquare size={14} /> Note interne
                    </button>
                    {mission ? (
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost cp-btn--sm"
                        onClick={() => { setReassignOpen(true); setProviderChoice(''); setReassignReason(''); setProviderSearch(''); }}
                      >
                        <UserCheck size={14} /> Réaffecter un prestataire
                      </button>
                    ) : null}
                    {mission && mission.status !== 'on_hold' ? (
                      <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => { setAction('suspend'); setReply(''); }}>
                        <PauseCircle size={14} /> Suspendre la mission
                      </button>
                    ) : null}
                    {statusOf(active) !== 'resolved' && statusOf(active) !== 'closed' ? (
                      <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => { setAction('resolve'); setReply(''); }}>
                        <CheckCircle2 size={14} /> Marquer comme résolu
                      </button>
                    ) : null}
                    {statusOf(active) !== 'closed' ? (
                      <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setAction('close'); setReply(''); }}>
                        Clôturer l’incident
                      </button>
                    ) : null}
                    {mission?.status === 'on_hold' ? (
                      <div className="cp-alert cp-alert--info">
                        <PlayCircle size={14} /> La mission reprend automatiquement lorsque l’incident est marqué résolu.
                      </div>
                    ) : null}
                  </div>
                </aside>
              </div>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setActive(null)}>Fermer</button>
            </footer>
          </section>
        </div>
      ) : null}

      {reassignOpen && active && mission ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Réaffecter la mission">
            <header className="cp-modal__head">
              <div>
                <h2>Réaffecter un prestataire</h2>
                <small>{mission.publicId} · sans nouvelle validation financière</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setReassignOpen(false)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <label className="cp-field">
                <span>Rechercher un prestataire</span>
                <input className="cp-input" value={providerSearch} onChange={(e) => setProviderSearch(e.target.value)} placeholder="Nom, compétence, zone…" />
              </label>
              <div className="cp-table-wrap" style={{ marginTop: 10 }}>
                <table className="cp-table ops-truncate">
                  <thead><tr><th>Sélection</th><th>Prestataire</th><th>Compétences</th><th>Zone</th></tr></thead>
                  <tbody>
                    {providers
                      .filter((p) => p.kyc_status === 'approved' && p.status !== 'suspended')
                      .filter((p) => !providerSearch.trim() || [p.business_name, p.legal_name, p.first_name, p.last_name, p.specialties, p.service_areas, p.city]
                        .filter(Boolean)
                        .some((value) => String(value).toLowerCase().includes(providerSearch.trim().toLowerCase())))
                      .map((p) => (
                        <tr key={p.public_id}>
                          <td>
                            <input type="radio" name="reassign-provider" checked={providerChoice === p.public_id} onChange={() => setProviderChoice(p.public_id)} />
                          </td>
                          <td><strong>{p.business_name || p.legal_name || `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || 'Prestataire'}</strong></td>
                          <td>{p.specialties || '—'}</td>
                          <td>{p.service_areas || p.city || '—'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <label className="cp-field">
                <span>Motif de la réaffectation</span>
                <textarea className="cp-textarea" rows={3} value={reassignReason} onChange={(e) => setReassignReason(e.target.value)} placeholder="Ex. : indisponibilité constatée sur l’incident…" />
              </label>
              <p className="cp-hint">Le montant et la commission de la mission restent inchangés : aucune nouvelle validation financière n’est requise. Le nouveau prestataire devra signer l’ordre.</p>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setReassignOpen(false)}>Annuler</button>
              <button
                type="button"
                className="cp-btn cp-btn--primary cp-btn--sm"
                disabled={busy || !providerChoice}
                onClick={() => void reassign()}
              >
                <UserCheck size={14} /> {busy ? 'Réaffectation…' : 'Réaffecter'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {action ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label={actionTitle}>
            <header className="cp-modal__head">
              <div>
                <h2>{actionTitle}</h2>
                <small>{active ? `${ticketRef(active)} · ${active.subject}` : ''}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => { setAction(null); setReply(''); }} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <label className="cp-field">
                <span>{action === 'internal' ? 'Note interne' : action === 'suspend' ? 'Motif de la suspension (obligatoire)' : action === 'close' ? 'Motif de clôture (obligatoire)' : 'Message'}</span>
                <textarea
                  className="cp-textarea"
                  rows={5}
                  value={reply}
                  onChange={(e) => setReply((e.target as HTMLTextAreaElement).value)}
                  placeholder={action === 'internal' ? 'Information réservée aux équipes internes…' : 'Précisez votre réponse…'}
                />
              </label>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setAction(null); setReply(''); }}>Annuler</button>
              <button
                type="button"
                className={`cp-btn ${action === 'suspend' ? 'cp-btn--danger' : 'cp-btn--primary'} cp-btn--sm`}
                disabled={busy || reply.trim().length < 2}
                onClick={() => void send()}
              >
                {busy ? 'Enregistrement…' : 'Confirmer'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}
