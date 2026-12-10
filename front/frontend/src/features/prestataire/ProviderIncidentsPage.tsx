// Incidents et assistance — déclaration motivée, justificatif, suivi du
// traitement et échanges avec le responsable des opérations.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, MessageSquare, Paperclip, Send } from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  kycApi, missionsApi, supportApi,
  type ConversationItem, type ConversationMessage, type MissionDetail, type SupportTicket,
} from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Input, Modal, PageHeader, Spinner, Textarea } from '../../components/ui';
import { formatDateTime } from '../../common/format';
import './prestataire.css';

const TICKET_LABELS: Record<string, string> = {
  open: 'Ouvert', in_progress: 'En cours de traitement', resolved: 'Résolu', closed: 'Fermé',
};
const PRIORITY_LABELS: Record<string, string> = {
  low: 'Faible', normal: 'Normale', high: 'Élevée', urgent: 'Urgente',
};

export function ProviderIncidentsPage() {
  const { user } = useAuth();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ subject: '', description: '', missionPublicId: '', priority: 'normal' });
  const [file, setFile] = useState<File | null>(null);
  const [createError, setCreateError] = useState('');

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ticketRes, missionRes, conversationRes] = await Promise.all([
        supportApi.tickets({ pageSize: 100 }),
        missionsApi.list().catch(() => [] as MissionDetail[]),
        supportApi.conversations().catch(() => [] as ConversationItem[]),
      ]);
      setTickets(Array.isArray(ticketRes) ? ticketRes : ticketRes.items ?? []);
      setMissions(Array.isArray(missionRes) ? missionRes : missionRes.items ?? []);
      const list = Array.isArray(conversationRes) ? conversationRes : [];
      setConversations(list);
      setSelected((current) => current ?? list[0]?.publicId ?? null);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Vos incidents sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!info) return; const t = window.setTimeout(() => setInfo(''), 2000); return () => window.clearTimeout(t); }, [info]);

  const loadThread = useCallback(async (publicId: string) => {
    setThreadLoading(true);
    try {
      setMessages(await supportApi.messages(publicId));
    } catch {
      setMessages([]);
    } finally {
      setThreadLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selected) return;
    void loadThread(selected);
  }, [selected, loadThread]);

  const filtered = useMemo(
    () => tickets.filter((t) => statusFilter === 'all' || t.status === statusFilter),
    [tickets, statusFilter],
  );

  const activeConversation = conversations.find((c) => c.publicId === selected) ?? null;

  const declare = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreateError('');
    if (form.subject.trim().length < 4 || form.description.trim().length < 10) {
      setCreateError('Indiquez un objet (4 caractères) et une description détaillée (10 caractères minimum).');
      return;
    }
    setBusy(true);
    try {
      let attachmentFileId: string | undefined;
      if (file) attachmentFileId = (await kycApi.uploadDocument(file, 'mission_evidence')).filePublicId;
      await supportApi.createTicket({
        subject: form.subject.trim(),
        description: form.description.trim(),
        priority: form.priority,
        ...(form.missionPublicId ? { missionPublicId: form.missionPublicId } : {}),
        ...(attachmentFileId ? { attachmentFileId } : {}),
      });
      setInfo('Incident déclaré. Le suivi est disponible ci-dessous.');
      setCreating(false);
      setForm({ subject: '', description: '', missionPublicId: '', priority: 'normal' });
      setFile(null);
      await load();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Déclaration impossible.');
    } finally {
      setBusy(false);
    }
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeConversation || !draft.trim()) return;
    setSending(true);
    try {
      await supportApi.postMessage(activeConversation.publicId, { body: draft.trim() });
      setDraft('');
      await loadThread(activeConversation.publicId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Envoi du message impossible.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="pv-page">
      <PageHeader
        title="Incidents et assistance"
        subtitle="Déclarez un incident ou un retard, joignez un justificatif, échangez avec le responsable des opérations et suivez le traitement."
      >
        <Button onClick={() => { setCreateError(''); setCreating(true); }}>
          <AlertTriangle size={15} /> Déclarer un incident
        </Button>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      <div className="pv-filters">
        <div className="pv-tabs" role="tablist" aria-label="Filtrer les incidents">
          {[
            { value: 'all', label: 'Tous' },
            { value: 'open', label: 'Ouverts' },
            { value: 'in_progress', label: 'En cours' },
            { value: 'resolved', label: 'Résolus' },
            { value: 'closed', label: 'Fermés' },
          ].map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={statusFilter === option.value}
              className={`pv-tab${statusFilter === option.value ? ' is-active' : ''}`}
              onClick={() => setStatusFilter(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className="pv-filters__spacer" />
        <span className="pv-muted">{filtered.length} signalement{filtered.length > 1 ? 's' : ''}</span>
      </div>

      {loading ? <Spinner label="Chargement de vos incidents…" /> : null}

      {!loading ? (
        <div className="pv-grid pv-grid--wide">
          <section className="pv-card">
            <div className="pv-card__head"><h2>Mes signalements</h2><small>Suivi assuré par l’assistance ALL BUSINESS</small></div>
            {filtered.length === 0 ? (
              <div className="pv-empty">Aucun signalement pour ce filtre.</div>
            ) : (
              <div className="pv-activity">
                {filtered.map((ticket) => (
                  <article className="pv-ticket" key={ticket.publicId || ticket.reference}>
                    <div className="pv-ticket__head">
                      <h3 className="pv-ticket__title">{ticket.subject}</h3>
                      <Badge status={ticket.status} label={TICKET_LABELS[ticket.status] ?? ticket.status} />
                    </div>
                    {ticket.description ? <p>{ticket.description}</p> : null}
                    {ticket.attachmentFileId ? (
                      <div className="pv-doc">
                        <span className="pv-doc__icon"><Paperclip size={14} /></span>
                        <div className="pv-doc__body">
                          <b>{ticket.attachmentName || 'Justificatif joint'}</b>
                          <small>Pièce transmise avec le signalement</small>
                        </div>
                        <button
                          type="button"
                          className="pv-action"
                          onClick={() => void kycApi.downloadFile(ticket.attachmentFileId!, ticket.attachmentName || 'justificatif')}
                        >
                          <Download size={13} /> Ouvrir
                        </button>
                      </div>
                    ) : null}
                    {ticket.resolution ? (
                      <p><strong>Résolution :</strong> {ticket.resolution}</p>
                    ) : null}
                    <div className="pv-ticket__foot">
                      <span>{ticket.reference || ticket.publicId} · {formatDateTime(ticket.createdAt)}</span>
                      <span>
                        Priorité {PRIORITY_LABELS[ticket.priority ?? 'normal'] ?? 'Normale'}
                        {ticket.missionTitle ? ` · ${ticket.missionTitle}` : ''}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="pv-card">
            <div className="pv-card__head">
              <h2><MessageSquare size={15} /> Échanges avec les opérations</h2>
              <small>{conversations.length} conversation(s)</small>
            </div>
            {conversations.length === 0 ? (
              <div className="pv-empty">Aucune conversation pour le moment. Les échanges liés à vos dossiers apparaîtront ici.</div>
            ) : (
              <>
                <label className="field">
                  <span>Conversation</span>
                  <select value={selected ?? ''} onChange={(e) => setSelected(e.target.value)}>
                    {conversations.map((conversation) => (
                      <option key={conversation.publicId} value={conversation.publicId}>
                        {conversation.subject}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="pv-activity" style={{ maxHeight: 330, overflowY: 'auto', paddingRight: 4 }}>
                  {threadLoading ? <Spinner label="Chargement des messages…" /> : null}
                  {!threadLoading && messages.length === 0 ? <div className="pv-empty">Aucun message.</div> : null}
                  {messages.map((message) => {
                    const mine = message.senderPublicId === user?.publicId;
                    return (
                      <div className="pv-ticket" key={message.id} style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
                        <div className="pv-ticket__head" style={{ width: '100%' }}>
                          <strong style={{ fontSize: 12 }}>
                            {mine ? 'Vous' : [message.senderFirstName, message.senderLastName].filter(Boolean).join(' ') || 'ALL BUSINESS'}
                          </strong>
                          <small className="pv-muted">{formatDateTime(message.createdAt)}</small>
                        </div>
                        <p style={{ width: '100%' }}>{message.body}</p>
                      </div>
                    );
                  })}
                </div>
                <form onSubmit={send} className="pv-row" style={{ marginTop: 10 }}>
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <Input label="Votre message" value={draft} onChange={setDraft} placeholder="Écrire aux opérations…" />
                  </div>
                  <Button type="submit" disabled={sending || !draft.trim()}>
                    <Send size={15} /> Envoyer
                  </Button>
                </form>
              </>
            )}
          </section>
        </div>
      ) : null}

      <Modal open={creating} title="Déclarer un incident ou un retard" onClose={() => setCreating(false)}>
        {createError ? <Alert kind="error">{createError}</Alert> : null}
        <form onSubmit={declare}>
          <Input label="Objet" value={form.subject} onChange={(v) => setForm({ ...form, subject: v })} required />
          <Textarea
            label="Description détaillée"
            value={form.description}
            onChange={(v) => setForm({ ...form, description: v })}
            rows={4}
            placeholder="Décrivez le problème, les conséquences et vos besoins…"
            required
          />
          <label className="field">
            <span>Mission concernée (facultatif)</span>
            <select value={form.missionPublicId} onChange={(e) => setForm({ ...form, missionPublicId: e.target.value })}>
              <option value="">— Aucune mission —</option>
              {missions.map((m) => (
                <option key={m.publicId} value={m.publicId}>{m.publicId} · {m.title || 'Prestation'}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Priorité</span>
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Justificatif (photo ou PDF, facultatif)</span>
            <input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <div className="pv-row">
            <Button type="submit" disabled={busy}><AlertTriangle size={15} /> {busy ? 'Envoi…' : 'Déclarer'}</Button>
            <Button type="button" variant="secondary" onClick={() => setCreating(false)}>Annuler</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
