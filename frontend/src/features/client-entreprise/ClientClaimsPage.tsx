// Réclamations — dépôt, pièces justificatives, référence, statut et réponses de l'agent.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, MessageSquare, Paperclip, Plus, Send } from 'lucide-react';
import {
  kycApi,
  missionsApi,
  requestsApi,
  supportApi,
  type ConversationItem,
  type ConversationMessage,
  type MissionDetail,
  type RequestItem,
  type SupportTicket,
} from '../../api/endpoints';
import {
  CAlert,
  CEmpty,
  CModal,
  CPageHead,
  CPanel,
  CSpinner,
  StatusBadge,
  errorMessage,
  formatDateTime,
  labelFor,
} from './client-ui';

const MOTIFS = [
  'Retard ou non-respect des délais',
  'Prestation incomplète ou non conforme',
  'Problème financier ou facturation',
  'Comportement ou communication',
  'Document manquant',
  'Autre motif',
];

export function ClientClaimsPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ motif: MOTIFS[0], subject: '', description: '', requestPublicId: '', missionPublicId: '' });
  const [files, setFiles] = useState<File[]>([]);
  const [detail, setDetail] = useState<SupportTicket | null>(null);
  const [thread, setThread] = useState<ConversationMessage[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [reply, setReply] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ticketRes, reqRes, misRes, convRes] = await Promise.all([
        supportApi.tickets({ pageSize: 50 }),
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        missionsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        supportApi.conversations().catch(() => []),
      ]);
      setTickets(ticketRes ? (Array.isArray(ticketRes) ? ticketRes : ticketRes.items ?? []) : []);
      setRequests(reqRes ? (Array.isArray(reqRes) ? reqRes : reqRes.items ?? []) : []);
      setMissions(misRes ? (Array.isArray(misRes) ? misRes : misRes.items ?? []) : []);
      setConversations(Array.isArray(convRes) ? convRes : []);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Vos réclamations sont momentanément indisponibles.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const conversationFor = (ticket: SupportTicket) =>
    conversations.find((c) => c.subject === `Réclamation — ${ticket.subject}`)
    ?? conversations.find((c) => c.subject.includes(ticket.subject.slice(0, 18)));

  const openDetail = async (ticket: SupportTicket) => {
    setDetail(ticket);
    setThread([]);
    const conv = conversationFor(ticket);
    if (!conv) return;
    setThreadLoading(true);
    try {
      const list = await supportApi.messages(conv.publicId);
      setThread(Array.isArray(list) ? list : []);
    } catch {
      setThread([]);
    } finally {
      setThreadLoading(false);
    }
  };

  const submit = async () => {
    setCreateError('');
    if (form.subject.trim().length < 4 || form.description.trim().length < 10) {
      setCreateError('Renseignez un objet (4 caractères) et une description (10 caractères minimum).');
      return;
    }
    setSubmitting(true);
    try {
      const attachments: string[] = [];
      for (const file of files) {
        const uploaded = await kycApi.uploadDocument(file, 'mission_evidence').catch(() => null);
        if (uploaded) attachments.push(uploaded.filePublicId);
      }
      const description = `${form.description.trim()}${attachments.length > 1 ? `\n\nPièces justificatives (identifiants) : ${attachments.slice(1).join(', ')}` : ''}`;
      const ticket = await supportApi.createTicket({
        subject: `${form.motif} — ${form.subject.trim()}`.slice(0, 160),
        description,
        ...(attachments[0] ? { attachmentFileId: attachments[0] } : {}),
        ...(form.requestPublicId ? { requestPublicId: form.requestPublicId } : {}),
        ...(form.missionPublicId ? { missionPublicId: form.missionPublicId } : {}),
      });
      // Fil de discussion avec l'agent : permet de lire ses réponses depuis cette page.
      await supportApi.createConversation({
        subject: `Réclamation — ${ticket.subject}`,
        ...(form.requestPublicId ? { requestPublicId: form.requestPublicId } : {}),
        ...(form.missionPublicId ? { missionPublicId: form.missionPublicId } : {}),
        initialMessage: form.description.trim(),
      }).catch(() => undefined);
      setCreating(false);
      setForm({ motif: MOTIFS[0], subject: '', description: '', requestPublicId: '', missionPublicId: '' });
      setFiles([]);
      setInfo(`Réclamation enregistrée. Référence : ${ticket.reference ?? ticket.publicId}.`);
      await load();
    } catch (err) {
      setCreateError(errorMessage(err, 'La réclamation n’a pas pu être enregistrée.'));
    } finally {
      setSubmitting(false);
    }
  };

  const sendReply = async () => {
    if (!detail || !reply.trim()) return;
    const conv = conversationFor(detail);
    if (!conv) {
      setError('La conversation liée à cette réclamation est indisponible.');
      return;
    }
    setReplyBusy(true);
    try {
      await supportApi.postMessage(conv.publicId, { body: reply.trim() });
      setReply('');
      const list = await supportApi.messages(conv.publicId);
      setThread(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(errorMessage(err, 'Message impossible à envoyer.'));
    } finally {
      setReplyBusy(false);
    }
  };

  const counts = useMemo(() => ({
    open: tickets.filter((t) => t.status === 'open').length,
    progress: tickets.filter((t) => t.status === 'in_progress').length,
    resolved: tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length,
  }), [tickets]);

  if (loading) return <CSpinner label="Chargement des réclamations…" />;

  return (
    <>
      <CPageHead
        title="Réclamations"
        subtitle="Signalez un problème lié à une demande, une mission ou une prestation. Chaque réclamation reçoit une référence et un suivi."
        actions={<button type="button" className="cp-btn cp-btn--primary" onClick={() => setCreating(true)}><Plus size={16} /> Ouvrir une réclamation</button>}
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {info ? <CAlert kind="success">{info}</CAlert> : null}

      <div className="cp-stats" style={{ marginBottom: 18 }}>
        <div className="cp-stat" style={{ cursor: 'default' }}><div className="cp-stat__top"><span className="cp-stat__icon"><AlertTriangle size={17} /></span></div><div className="cp-stat__value">{counts.open + counts.progress}</div><div className="cp-stat__label">Réclamations en cours</div></div>
        <div className="cp-stat" style={{ cursor: 'default' }}><div className="cp-stat__top"><span className="cp-stat__icon"><Send size={17} /></span></div><div className="cp-stat__value">{counts.resolved}</div><div className="cp-stat__label">Réclamations traitées</div></div>
        <div className="cp-stat" style={{ cursor: 'default' }}><div className="cp-stat__top"><span className="cp-stat__icon"><MessageSquare size={17} /></span></div><div className="cp-stat__value">{tickets.length}</div><div className="cp-stat__label">Total de vos réclamations</div></div>
      </div>

      <CPanel title="Mes réclamations" subtitle="Suivez leur statut et les réponses de l'agent.">
        {tickets.length === 0 ? <CEmpty icon={AlertTriangle}>Aucune réclamation déposée.</CEmpty> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {tickets.map((t) => {
              const conv = conversationFor(t);
              return (
                <article key={t.publicId} className="cp-mobile-card" style={{ padding: '13px 14px' }}>
                  <div className="cp-between">
                    <div style={{ minWidth: 0 }}>
                      <div className="cp-hint" style={{ fontWeight: 700, color: 'var(--cp-accent)' }}>{t.reference ?? t.publicId}</div>
                      <div style={{ fontSize: 13.4, fontWeight: 650, marginTop: 2 }}>{t.subject}</div>
                      <div className="cp-hint" style={{ marginTop: 3 }}>Ouverte le {formatDateTime(t.createdAt)} · {conv ? `${conv.messageCount} échange(s)` : 'Suivi par l’agent'}</div>
                    </div>
                    <div className="cp-row">
                      <StatusBadge status={t.status} label={labelFor('other', t.status)} />
                      <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void openDetail(t)}>Consulter</button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </CPanel>

      <CModal
        open={creating}
        title="Ouvrir une réclamation"
        subtitle="Décrivez le problème et joignez les pièces utiles."
        size="lg"
        onClose={() => setCreating(false)}
        footer={<>
          <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setCreating(false)}>Annuler</button>
          <button type="button" className="cp-btn cp-btn--primary" disabled={submitting} onClick={() => void submit()}>{submitting ? 'Envoi…' : 'Déposer la réclamation'}</button>
        </>}
      >
        {createError ? <CAlert kind="error">{createError}</CAlert> : null}
        <div className="cp-form-section">
          <h3>Motif et description</h3>
          <label className="cp-field">
            <span>Motif *</span>
            <select className="cp-select" value={form.motif} onChange={(e) => setForm({ ...form, motif: e.target.value })}>
              {MOTIFS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="cp-field">
            <span>Objet *</span>
            <input className="cp-input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Résumez le problème en quelques mots" maxLength={120} />
          </label>
          <label className="cp-field">
            <span>Description précise *</span>
            <textarea className="cp-textarea" rows={5} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Faits, dates, références et résultat attendu…" />
          </label>
        </div>
        <div className="cp-form-section">
          <h3>Dossier concerné</h3>
          <div className="cp-form-grid">
            <label className="cp-field">
              <span>Demande</span>
              <select className="cp-select" value={form.requestPublicId} onChange={(e) => setForm({ ...form, requestPublicId: e.target.value, missionPublicId: '' })}>
                <option value="">Aucune</option>
                {requests.map((r) => <option key={r.publicId} value={r.publicId}>{r.reference} · {r.title}</option>)}
              </select>
            </label>
            <label className="cp-field">
              <span>Mission</span>
              <select className="cp-select" value={form.missionPublicId} onChange={(e) => setForm({ ...form, missionPublicId: e.target.value, requestPublicId: '' })}>
                <option value="">Aucune</option>
                {missions.map((m) => <option key={m.publicId} value={m.publicId}>{m.publicId} · {m.title || 'Prestation'}</option>)}
              </select>
            </label>
          </div>
          <label className="cp-field">
            <span><Paperclip size={13} style={{ verticalAlign: '-2px' }} /> Pièces justificatives</span>
            <input type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} style={{ padding: 8 }} />
          </label>
          {files.length > 0 ? <p className="cp-hint">{files.length} fichier(s) sélectionné(s).</p> : null}
        </div>
      </CModal>

      <CModal
        open={detail != null}
        title={detail ? detail.subject : 'Réclamation'}
        subtitle={detail ? `Référence ${detail.reference ?? detail.publicId} · ${formatDateTime(detail.createdAt)}` : undefined}
        size="lg"
        onClose={() => setDetail(null)}
        footer={detail && conversationFor(detail) ? (
          <div style={{ display: 'flex', gap: 8, width: '100%' }}>
            <input className="cp-input" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Répondre à l'agent…" />
            <button type="button" className="cp-btn cp-btn--primary" disabled={replyBusy || !reply.trim()} onClick={() => void sendReply()}><Send size={15} /> Envoyer</button>
          </div>
        ) : undefined}
      >
        {detail ? (
          <>
            <div className="cp-between" style={{ marginBottom: 12 }}>
              <StatusBadge status={detail.status} label={labelFor('other', detail.status)} />
              <span className="cp-hint">Ouverte le {formatDateTime(detail.createdAt)}</span>
            </div>
            <div className="cp-kv"><span>Référence</span><strong>{detail.reference ?? detail.publicId}</strong></div>
            <div className="cp-kv"><span>Motif</span><strong>{detail.subject.split(' — ')[0] || detail.subject}</strong></div>
            {detail.requestReference || detail.requestPublicId ? (
              <div className="cp-kv"><span>Demande concernée</span><strong>{detail.requestReference ?? detail.requestPublicId}</strong></div>
            ) : null}
            {detail.missionPublicId ? (
              <div className="cp-kv"><span>Mission concernée</span><strong>{detail.missionTitle ?? detail.missionPublicId}</strong></div>
            ) : null}
            <div className="cp-kv"><span>Description</span><strong style={{ fontWeight: 400, whiteSpace: 'pre-wrap' }}>{detail.description || '—'}</strong></div>
            {detail.attachmentFileId ? (
              <div className="cp-kv">
                <span>Justificatif</span>
                <strong>
                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => void kycApi.downloadFile(detail.attachmentFileId!, detail.attachmentName ?? 'justificatif')}>
                    <Download size={13} /> {detail.attachmentName ?? 'Télécharger'}
                  </button>
                </strong>
              </div>
            ) : null}
            {detail.resolution ? (
              <div className="cp-kv"><span>Observations</span><strong style={{ fontWeight: 400, whiteSpace: 'pre-wrap' }}>{detail.resolution}</strong></div>
            ) : null}
            {detail.updatedAt ? (
              <div className="cp-kv"><span>Dernière mise à jour</span><strong>{formatDateTime(detail.updatedAt)}</strong></div>
            ) : null}
            <div className="cp-divider" />
            <h3 style={{ fontSize: 13, marginBottom: 10 }}>Échanges avec l'agent</h3>
            {threadLoading ? <CSpinner label="Chargement…" /> : null}
            {!threadLoading && thread.length === 0 ? (
              <CEmpty icon={MessageSquare}>Aucune réponse pour le moment. Vous pouvez écrire à l'agent ci-dessous.</CEmpty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {thread.map((m) => (
                  <div key={m.id} style={{ padding: '9px 11px', borderRadius: 10, background: 'var(--cp-surface-2)', border: '1px solid var(--cp-line)' }}>
                    <div className="cp-hint">{formatDateTime(m.createdAt)}</div>
                    <p style={{ fontSize: 12.8, marginTop: 3, whiteSpace: 'pre-wrap' }}>{m.body}</p>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}
      </CModal>
    </>
  );
}
