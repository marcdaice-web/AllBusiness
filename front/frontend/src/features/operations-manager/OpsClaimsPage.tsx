// Gestion des réclamations — responsable des opérations.
// Référence, client, mission, motif, date, priorité et statut. Consultation des
// échanges et justificatifs, demande d'explications, traitement, résolution,
// rejet motivé et clôture.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  MessageSquare,
  RotateCcw,
  Search,
  XCircle,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  missionsApi,
  supportApi,
  type ConversationMessage,
  type MissionDetail,
  type SupportTicket,
} from '../../api/endpoints';
import { formatDate, formatDateTime } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentPageHead, AgentSpinner } from '../agent-centre-appel/agent-ui';

type Priority = 'low' | 'normal' | 'high' | 'urgent';

const PRIORITY_META: Record<Priority, { label: string; tone: string }> = {
  urgent: { label: 'Urgente', tone: 'danger' },
  high: { label: 'Haute', tone: 'warning' },
  normal: { label: 'Normale', tone: 'info' },
  low: { label: 'Basse', tone: 'neutral' },
};

const STATUS_META: Record<string, { label: string; tone: string }> = {
  open: { label: 'Ouverte', tone: 'warning' },
  in_progress: { label: 'En cours', tone: 'info' },
  resolved: { label: 'Résolue', tone: 'success' },
  closed: { label: 'Clôturée', tone: 'neutral' },
};

function asList<T>(res: { items: T[] } | T[] | null): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

export function OpsClaimsPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useAutoDismiss(error, setError);
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [periodFilter, setPeriodFilter] = useState('all');
  const [evidenceOpen, setEvidenceOpen] = useState(false);

  const [active, setActive] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [mission, setMission] = useState<MissionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [resolution, setResolution] = useState<{ action: 'resolve' | 'reject' | 'close'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setTickets(asList(await supportApi.tickets({ scope: 'all', pageSize: 100 })));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Réclamations indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const cutoff = periodFilter === 'all'
      ? null
      : (() => { const date = new Date(); date.setDate(date.getDate() - Number(periodFilter)); return date; })();
    return tickets.filter((t) => {
      if (priorityFilter && (t.priority ?? 'normal') !== priorityFilter) return false;
      if (statusFilter && t.status !== statusFilter) return false;
      if (typeFilter === 'mission' && !t.missionPublicId) return false;
      if (typeFilter === 'service' && t.missionPublicId) return false;
      if (cutoff && t.createdAt && new Date(t.createdAt) < cutoff) return false;
      if (!term) return true;
      return [t.reference, t.subject, t.clientName, t.missionPublicId, t.missionTitle, t.description]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [tickets, search, priorityFilter, statusFilter, typeFilter, periodFilter]);

  const open = async (ticket: SupportTicket) => {
    setActive(ticket);
    setEvidenceOpen(false);
    setDetailLoading(true);
    setMessages([]);
    setMission(null);
    setError('');
    try {
      const conversations = await supportApi.conversations().catch(() => []);
      const linked = conversations.find(
        (c) => (ticket.missionPublicId && c.missionPublicId === ticket.missionPublicId) || c.subject.includes(ticket.reference ?? ''),
      );
      if (linked) setMessages(await supportApi.messages(linked.publicId).catch(() => []));
      if (ticket.missionPublicId) setMission(await missionsApi.get(ticket.missionPublicId).catch(() => null));
    } finally {
      setDetailLoading(false);
    }
  };

  const update = async (ticket: SupportTicket, body: Record<string, unknown>, message: string) => {
    setBusy(true);
    setError('');
    try {
      await supportApi.updateTicket(ticket.reference ?? ticket.publicId ?? '', body);
      setNotice(message);
      setActive(null);
      setEvidenceOpen(false);
      setResolution(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Mise à jour impossible.');
    } finally {
      setBusy(false);
    }
  };

  const askExplanations = async (ticket: SupportTicket) => {
    setError('');
    try {
      const conversations = await supportApi.conversations();
      const existing = conversations.find(
        (c) => (ticket.missionPublicId && c.missionPublicId === ticket.missionPublicId) || c.subject.includes(ticket.reference ?? ''),
      );
      const body = `Explications demandées par les opérations sur la réclamation ${ticket.reference} : merci de préciser les faits, les pièces et la solution attendue.`;
      if (existing) await supportApi.postMessage(existing.publicId, { body });
      else await supportApi.createConversation({
        subject: `Réclamation ${ticket.reference}`,
        ...(ticket.missionPublicId ? { missionPublicId: ticket.missionPublicId } : {}),
        initialMessage: body,
        includeSupportAgent: true,
      });
      setNotice('Demande d’explications envoyée.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demande impossible.');
    }
  };

  const confirmResolution = async () => {
    if (!active || !resolution) return;
    if (resolution.text.trim().length < 5) {
      setError('Le motif ou la résolution est obligatoire (5 caractères minimum).');
      return;
    }
    const status = resolution.action === 'resolve' ? 'resolved' : 'closed';
    const prefix = resolution.action === 'reject' ? 'Rejet : ' : resolution.action === 'close' ? 'Clôture : ' : '';
    await update(
      active,
      { status, resolution: `${prefix}${resolution.text.trim()}` },
      resolution.action === 'resolve' ? 'Réclamation résolue.' : resolution.action === 'reject' ? 'Réclamation rejetée et clôturée.' : 'Réclamation clôturée.',
    );
  };

  return (
    <>
      <AgentPageHead title="Gestion des réclamations" />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <div className="ops-filters">
        <div className="ops-filters__row ops-filters__row--inline">
          <label className="cp-field ops-filter-search">
            <span>Recherche</span>
            <input
              className="cp-input"
              placeholder="Référence, client, mission, motif…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') setSearch(searchInput); }}
            />
          </label>
          <label className="cp-field">
            <span>Priorité</span>
            <select className="cp-select" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="">Toutes les priorités</option>
              <option value="urgent">Urgente</option>
              <option value="high">Haute</option>
              <option value="normal">Normale</option>
              <option value="low">Basse</option>
            </select>
          </label>
          <label className="cp-field">
            <span>Statut</span>
            <select className="cp-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Tous les statuts</option>
              <option value="open">Ouverte</option>
              <option value="in_progress">En cours</option>
              <option value="resolved">Résolue</option>
              <option value="closed">Clôturée</option>
            </select>
          </label>
          <label className="cp-field">
            <span>Type de réclamation</span>
            <select className="cp-select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">Tous les types</option>
              <option value="mission">Liée à une mission</option>
              <option value="service">Réclamation de service</option>
            </select>
          </label>
        </div>
        <div className="ops-filters__actions">
          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setSearch(searchInput)}>
            <Search size={14} /> Rechercher
          </button>
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setSearchInput(''); setSearch(''); setPriorityFilter(''); setStatusFilter(''); setTypeFilter(''); setPeriodFilter('all'); }}>
            <RotateCcw size={14} /> Réinitialiser
          </button>
          <span className="cp-hint">{rows.length} réclamation(s)</span>
        </div>
      </div>

      {loading ? <AgentSpinner label="Chargement des réclamations…" /> : null}
      {!loading && tickets.length === 0 ? <AgentEmpty title="Aucune réclamation" hint="Les réclamations clients apparaîtront ici." /> : null}
      {!loading && tickets.length > 0 && rows.length === 0 ? <AgentNoResult /> : null}

      {!loading && rows.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table ops-table">
            <thead>
              <tr><th>Référence</th><th>Client</th><th>Mission</th><th>Motif</th><th>Date</th><th>Priorité</th><th>Statut</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
            </thead>
            <tbody>
              {rows.map((ticket) => {
                const priority = (ticket.priority ?? 'normal') as Priority;
                const status = STATUS_META[ticket.status] ?? { label: ticket.status, tone: 'neutral' };
                return (
                  <tr key={ticket.reference}>
                    <td data-label="Référence"><strong>{ticket.reference}</strong></td>
                    <td data-label="Client">{ticket.clientName || '—'}</td>
                    <td data-label="Mission">{ticket.missionTitle || ticket.missionPublicId || '—'}</td>
                    <td data-label="Motif">{ticket.subject}</td>
                    <td data-label="Date">{formatDate(ticket.createdAt)}</td>
                    <td data-label="Priorité"><span className={`cp-badge cp-badge--${PRIORITY_META[priority].tone}`}>{PRIORITY_META[priority].label}</span></td>
                    <td data-label="Statut"><span className={`cp-badge cp-badge--${status.tone}`}>{status.label}</span></td>
                    <td data-label="Actions" className="ops-table__actions">
                      <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void open(ticket)}>
                        <AlertTriangle size={14} /> Traiter
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {detailLoading ? <AgentSpinner label="Ouverture de la réclamation…" /> : null}

      {active ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setActive(null); }}>
          <section className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Réclamation">
            <header className="cp-modal__head">
              <div><h2>{active.subject}</h2><small>{active.reference} · {active.clientName || 'Client'}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setActive(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="ops-meta">
                <div><span>Statut</span><strong>{STATUS_META[active.status]?.label ?? active.status}</strong></div>
                <div><span>Priorité</span><strong>{PRIORITY_META[(active.priority ?? 'normal') as Priority].label}</strong></div>
                <div><span>Mission</span><strong>{active.missionTitle || active.missionPublicId || '—'}</strong></div>
                <div><span>Ouverte le</span><strong>{formatDateTime(active.createdAt)}</strong></div>
              </div>

              <h3>Motif de la réclamation</h3>
              <p className="ops-description">{active.description || active.subject}</p>
              {active.resolution ? <div className="cp-alert cp-alert--info">Résolution enregistrée : {active.resolution}</div> : null}

              <h3><MessageSquare size={14} /> Échanges</h3>
              {messages.length === 0 ? <p className="cp-hint">Aucun échange lié pour le moment.</p> : (
                <ul className="ops-messages">
                  {messages.map((msg) => (
                    <li key={msg.id} className={msg.isInternal ? 'is-internal' : ''}>
                      <strong>{`${msg.senderFirstName ?? ''} ${msg.senderLastName ?? ''}`.trim() || 'Utilisateur'}</strong>
                      <small>{formatDateTime(msg.createdAt)}</small>
                      <p>{msg.body}</p>
                    </li>
                  ))}
                </ul>
              )}

              <h3>Justificatifs</h3>
              {!mission ? <p className="cp-hint">Aucune mission liée : pas de justificatif de mission.</p> : (mission.evidences ?? []).length === 0 ? (
                <p className="cp-hint">Aucun justificatif déposé sur la mission.</p>
              ) : (
                <ul className="ops-docs">
                  {(mission.evidences ?? []).map((proof, index) => (
                    <li key={`${proof.kind}-${index}`}>
                      <span>{proof.kind === 'end_proof' ? 'Preuve de fin' : proof.kind === 'issue' ? 'Incident' : 'Avancement'}</span>
                      <small>{formatDateTime(proof.createdAt)}</small>
                      {proof.note ? <em>{proof.note}</em> : null}
                    </li>
                  ))}
                </ul>
              )}

              <label className="cp-field" style={{ marginTop: 12 }}>
                <span>Priorité de traitement</span>
                <select
                  className="cp-select"
                  value={(active.priority ?? 'normal')}
                  onChange={(e) => void update(active, { priority: e.target.value }, 'Priorité mise à jour.')}
                >
                  <option value="urgent">Urgente</option>
                  <option value="high">Haute</option>
                  <option value="normal">Normale</option>
                  <option value="low">Basse</option>
                </select>
              </label>
            </div>
            <footer className="cp-modal__foot">
              <div className="ops-actions-wrap">
                {active.status === 'open' ? (
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={busy} onClick={() => void update(active, { status: 'in_progress' }, 'Réclamation prise en charge.')}>
                    Prendre en charge
                  </button>
                ) : null}
                <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => setEvidenceOpen(true)}>
                  <FileText size={14} /> Examiner les justificatifs
                </button>
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => void askExplanations(active)}>
                  <MessageSquare size={14} /> Contacter les personnes concernées
                </button>
                {active.status !== 'resolved' && active.status !== 'closed' ? (
                  <>
                    <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setResolution({ action: 'resolve', text: '' })}>
                      <CheckCircle2 size={14} /> Ajouter une décision
                    </button>
                    <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => setResolution({ action: 'reject', text: '' })}>
                      <XCircle size={14} /> Rejeter
                    </button>
                  </>
                ) : null}
                {active.status === 'resolved' ? (
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => setResolution({ action: 'close', text: 'Clôture après résolution.' })}>
                    Clôturer
                  </button>
                ) : null}
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setActive(null)}>Fermer</button>
              </div>
            </footer>
          </section>
        </div>
      ) : null}

      {active && evidenceOpen ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Justificatifs de la réclamation">
            <header className="cp-modal__head">
              <div><h2>Justificatifs examinés</h2><small>{active.reference} · {active.subject}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setEvidenceOpen(false)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              {!mission ? (
                <p className="cp-hint">Aucune mission liée : les échanges écrits constituent les éléments du dossier.</p>
              ) : (mission.evidences ?? []).length === 0 ? (
                <p className="cp-hint">Aucun justificatif déposé sur la mission.</p>
              ) : (
                <ul className="ops-docs">
                  {(mission.evidences ?? []).map((proof, index) => (
                    <li key={`${proof.kind}-${index}`}>
                      <FileText size={15} />
                      <span>{proof.kind === 'end_proof' ? 'Preuve de fin' : proof.kind === 'issue' ? 'Incident' : 'Avancement'}</span>
                      <small>{formatDateTime(proof.createdAt)}</small>
                      {proof.note ? <em>{proof.note}</em> : null}
                    </li>
                  ))}
                </ul>
              )}
              <h3>Échanges du dossier</h3>
              {messages.length === 0 ? <p className="cp-hint">Aucun échange enregistré.</p> : (
                <ul className="ops-messages">
                  {messages.map((msg) => (
                    <li key={msg.id} className={msg.isInternal ? 'is-internal' : ''}>
                      <strong>{`${msg.senderFirstName ?? ''} ${msg.senderLastName ?? ''}`.trim() || 'Utilisateur'}</strong>
                      <small>{formatDateTime(msg.createdAt)}</small>
                      <p>{msg.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setEvidenceOpen(false)}>Fermer</button>
            </footer>
          </section>
        </div>
      ) : null}

      {active && resolution ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Décision sur la réclamation">
            <header className="cp-modal__head">
              <div>
                <h2>{resolution.action === 'resolve' ? 'Résoudre la réclamation' : resolution.action === 'reject' ? 'Rejeter la réclamation' : 'Clôturer la réclamation'}</h2>
                <small>{active.reference}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setResolution(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <label className="cp-field">
                <span>{resolution.action === 'resolve' ? 'Résolution communiquée au client' : 'Motif (obligatoire)'}</span>
                <textarea className="cp-textarea" rows={4} value={resolution.text} onChange={(e) => setResolution({ ...resolution, text: e.target.value })} />
              </label>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setResolution(null)}>Annuler</button>
              <button type="button" className={`cp-btn ${resolution.action === 'reject' ? 'cp-btn--danger' : 'cp-btn--primary'} cp-btn--sm`} disabled={busy} onClick={() => void confirmResolution()}>
                <ArrowRight size={14} /> {busy ? 'Enregistrement…' : 'Confirmer'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}
