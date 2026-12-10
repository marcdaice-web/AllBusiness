// Messagerie des dossiers (4.2 / 4.6) — échanges client ↔ agent, notes internes.
// Les conversations sont rattachées à une demande ou une mission ; l’agent affecté
// et le prestataire concerné sont ajoutés automatiquement par le serveur.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Mic, Paperclip, Send, ShieldCheck, Square, Trash2, X } from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  requestsApi, supportApi,
  type ConversationItem, type ConversationMessage, type InternalContact,
} from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Button, Empty, Input, PageHeader, Spinner, Textarea } from '../../components/ui';
import { MessageAttachments } from '../../components/messaging/MessagingExtras';
import { formatDateTime } from '../../common/format';
import './messages.css';

type PendingFile = {
  filePublicId: string;
  name: string;
  kind: 'image' | 'pdf' | 'audio' | 'document';
};

const attachmentKind = (mime: string): PendingFile['kind'] => {
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('audio/')) return 'audio';
  return 'document';
};

export function MessagesPage() {
  const { can, user } = useAuth();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [draft, setDraft] = useState('');
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [emoji, setEmoji] = useState('');
  const emojiHistory = useRef<Set<string>>(new Set());
  const editTimeoutRefs = useRef<Record<string, NodeJS.Timeout>>({});

  // Les confirmations propres au prestataire (et aux autres acteurs) restent
  // visibles deux secondes, puis disparaissent automatiquement.
  useEffect(() => {
    if (!info) return;
    const timer = window.setTimeout(() => setInfo(''), 2000);
    return () => window.clearTimeout(timer);
  }, [info]);

  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ subject: '', requestPublicId: '', missionPublicId: '', initialMessage: '' });
  const [createError, setCreateError] = useState('');
  const [creatingBusy, setCreatingBusy] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [contacts, setContacts] = useState<InternalContact[]>([]);
  const [createRecipient, setCreateRecipient] = useState('');
  const [contactAll, setContactAll] = useState(false);
  // Recherche et filtres de la messagerie (modèle vendeur).
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread' | 'read'>('all');
  // Sélection multiple des messages pour la suppression groupée.
  const [selectedMessages, setSelectedMessages] = useState<Set<number>>(new Set());
  const [deletingMessages, setDeletingMessages] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const isAgent = can('ticket.handle', 'request.assign', 'mission.view_all');
  // Pièce jointe au dossier : réservée aux agents habilités à compléter la demande.
  const canAttach = can('request.update');
  const isAdmin = can('users.manage');

  const loadConversations = useCallback(async () => {
    try {
      const list = await supportApi.conversations({
        ...(appliedSearch ? { q: appliedSearch } : {}),
        ...(filter !== 'all' ? { filter } : {}),
      });
      const items = Array.isArray(list) ? list : [];
      setConversations(items);
      setSelected((current) => (current && items.some((c) => c.publicId === current)) ? current : (items[0]?.publicId ?? null));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'La messagerie est indisponible.');
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, filter]);

  const loadThread = useCallback(async (publicId: string) => {
    setLoadingThread(true);
    try {
      const list = await supportApi.messages(publicId);
      const items = Array.isArray(list) ? list : [];
      setMessages(items);
      const last = [...items].reverse().find((message) => !message.deletedAt && !message.isInternal);
      if (last) void supportApi.markRead(publicId, last.id).catch(() => undefined);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Conversation introuvable.');
    } finally {
      setLoadingThread(false);
    }
  }, []);

  useEffect(() => { void loadConversations(); }, [loadConversations]);

  // Débounce de la recherche (modèle vendeur).
  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const resetFilters = () => {
    setSearch('');
    setAppliedSearch('');
    setFilter('all');
  };

  // Contacts internes réservés à l'administrateur principal (agent du centre d'appel,
  // responsable des opérations, responsable financier).
  useEffect(() => {
    if (!isAdmin) return;
    void supportApi.contacts().then((list) => setContacts(Array.isArray(list) ? list : [])).catch(() => setContacts([]));
  }, [isAdmin]);

  useEffect(() => {
    if (!recording) {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
      return;
    }
    recordTimerRef.current = window.setInterval(() => setRecordSeconds((value) => value + 1), 1000);
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
    };
  }, [recording]);
  useEffect(() => { setSelectedMessages(new Set()); }, [selected]);

  useEffect(() => {
    if (!selected) return;
    void loadThread(selected);
    const timer = window.setInterval(() => void loadThread(selected), 15000);
    return () => window.clearInterval(timer);
  }, [selected, loadThread]);

  const active = useMemo(
    () => conversations.find((conversation) => conversation.publicId === selected) ?? null,
    [conversations, selected],
  );

  const attachDocument = async (selected: FileList | null) => {
    if (!active?.requestPublicId || !selected || selected.length === 0) return;
    setAttaching(true);
    setError('');
    setInfo('');
    try {
      const file = selected[0];
      const uploaded = await requestsApi.uploadAttachment(active.requestPublicId, file);
      await supportApi.postMessage(active.publicId, {
        body: `Document joint au dossier : ${uploaded.originalName} (pièce ${uploaded.filePublicId}).`,
      });
      setInfo('Document joint au dossier et signalé dans la conversation.');
      await loadThread(active.publicId);
      await loadConversations();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Envoi du document impossible.');
    } finally {
      setAttaching(false);
    }
  };

  /** Téléversement des pièces jointes (image, PDF, audio) avant l'envoi du message. */
  const uploadFiles = async (files: FileList | File[] | null) => {
    if (!active || !files) return;
    const list = Array.from(files);
    if (list.length === 0) return;
    setAttaching(true);
    setError('');
    try {
      for (const file of list) {
        if (file.size > 15 * 1024 * 1024) {
          setError(`« ${file.name} » dépasse la taille maximale de 15 Mo.`);
          continue;
        }
        const uploaded = await supportApi.uploadAttachment(active.publicId, file);
        setPendingFiles((current) => [
          ...current,
          { filePublicId: uploaded.filePublicId, name: uploaded.originalName, kind: attachmentKind(uploaded.mimeType) },
        ]);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'La pièce jointe n’a pas pu être préparée.');
    } finally {
      setAttaching(false);
    }
  };

  const startRecording = async () => {
    if (recording) return;
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('L’enregistrement vocal n’est pas pris en charge par ce navigateur.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
      const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const type = recorder.mimeType || mimeType || 'audio/webm';
        const extension = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size > 0) {
          const file = new File([blob], `message-vocal-${Date.now()}.${extension}`, { type });
          void uploadFiles([file]).then(() => setInfo('Message vocal prêt à être envoyé.'));
        }
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecordSeconds(0);
      setRecording(true);
    } catch {
      setError('L’accès au microphone est refusé. Autorisez-le pour enregistrer un message vocal.');
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    recorderRef.current = null;
    setRecording(false);
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || (!draft.trim() && pendingFiles.length === 0)) return;
    setSending(true);
    setError('');
    setInfo('');
    try {
      await supportApi.postMessage(active.publicId, {
        body: `${draft.trim()} ${emoji}`.trim(),
        internal: isAgent && internal,
        ...(pendingFiles.length ? { attachmentPublicIds: pendingFiles.map((file) => file.filePublicId) } : {}),
      });
      setPendingFiles([]);
      setDraft('');
      setEmoji('');
      setInfo(internal ? 'Note interne enregistrée (visible uniquement par les agents).' : 'Message envoyé.');
      await loadThread(active.publicId);
      await loadConversations();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Envoi impossible.');
    } finally {
      setSending(false);
    }
  };

  // Vérifie si un message peut être modifié (dans les 15 minutes suivant l'envoi).
  // La fenêtre serveur reste la référence ; l'interface ne fait que la refléter.
  const canEditMessage = (message: ConversationMessage) => {
    if (message.senderPublicId !== user?.publicId) return false;
    const sentTime = new Date(message.createdAt).getTime();
    const now = new Date().getTime();
    const fifteenMinutes = 15 * 60 * 1000;
    return now - sentTime <= fifteenMinutes || Boolean(message.isEditable);
  };

  // Gère la modification d'un message (dans les 15 minutes)
  const editMessage = async (messageId: number, newBody: string) => {
    try {
      await supportApi.editMessage(active!.publicId, messageId, newBody);
      setEditing(null);
      setEditDraft('');
      await loadThread(active!.publicId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Modification refusée.');
    }
  };
  /** Suppression groupée des messages sélectionnés (auteur ou modération). */
  const deleteSelectedMessages = async () => {
    if (!active || selectedMessages.size === 0) return;
    if (!window.confirm(`Supprimer définitivement ${selectedMessages.size} message(s) sélectionné(s) ?`)) return;
    setDeletingMessages(true);
    setError('');
    setInfo('');
    try {
      const res = await supportApi.deleteMessages(active.publicId, [...selectedMessages], 'all');
      setSelectedMessages(new Set());
      setInfo(
        res.deleted === res.requested
          ? `${res.deleted} message(s) supprimé(s).`
          : `${res.deleted} message(s) supprimé(s) sur ${res.requested} — les autres ne vous appartiennent pas.`,
      );
      await loadThread(active.publicId);
      await loadConversations();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'La suppression a échoué.');
    } finally {
      setDeletingMessages(false);
    }
  };

  /** Suppression d'une conversation depuis sa liste. */
  const removeConversation = async (publicId: string, subject: string) => {
    if (!window.confirm(`Supprimer la conversation « ${subject} » ?`)) return;
    setError('');
    setInfo('');
    try {
      const res = await supportApi.deleteConversation(publicId);
      setInfo(
        res.scope === 'all'
          ? 'Conversation supprimée pour tous les participants.'
          : 'Conversation retirée de votre liste.',
      );
      if (selected === publicId) setSelected(null);
      await loadConversations();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'La suppression de la conversation a échoué.');
    }
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreateError('');
    setCreatingBusy(true);
    try {
      if (isAdmin && !contactAll && !createRecipient && !form.requestPublicId.trim() && !form.missionPublicId.trim()) {
        setCreateError('Sélectionnez l’acteur interne à contacter.');
        setCreatingBusy(false);
        return;
      }
      // L'objet n'est plus obligatoire : le serveur en génère un si le champ est vide.
      const created = await supportApi.createConversation({
        ...(form.subject.trim() ? { subject: form.subject.trim() } : {}),
        ...(form.requestPublicId.trim() ? { requestPublicId: form.requestPublicId.trim() } : {}),
        ...(form.missionPublicId.trim() ? { missionPublicId: form.missionPublicId.trim() } : {}),
        ...(form.initialMessage.trim() ? { initialMessage: form.initialMessage.trim() } : {}),
        ...(isAdmin && (contactAll || createRecipient)
          ? { participantPublicIds: contactAll ? contacts.map((c) => c.publicId) : [createRecipient] }
          : {}),
      });
      setForm({ subject: '', requestPublicId: '', missionPublicId: '', initialMessage: '' });
      setCreateRecipient('');
      setContactAll(false);
      setCreating(false);
      setInfo('Conversation ouverte. Les acteurs liés au dossier peuvent désormais répondre.');
      await loadConversations();
      setSelected(created.publicId);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Création impossible.');
    } finally {
      setCreatingBusy(false);
    }
  };

  if (loading) return <Spinner label="Chargement de la messagerie…" />;

  return (
    <>
      <PageHeader
        title="Messagerie des dossiers"
        subtitle="Échangez avec l’agent chargé de votre dossier ou avec le client. Chaque message est horodaté et conservé."
      />
      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      <div className="msg-layout">
        <aside className="card" style={{ margin: 0, padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 14.5 }}>Conversations</h2>
            <Button type="button" variant="secondary" onClick={() => setCreating((value) => !value)}>
              + Nouvelle
            </Button>
          </div>

          <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher..."
              style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid var(--line)' }}
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['all', 'unread', 'read'] as const).map((f) => (
                <button key={f} type="button" onClick={() => setFilter(f)} style={{ padding: '4px 10px', borderRadius: 999, border: '1px solid var(--line)', background: filter === f ? 'var(--primary)' : 'var(--surface)', color: filter === f ? '#fff' : 'var(--text)', cursor: 'pointer', fontSize: 12 }}>
                  {f === 'all' ? 'Toutes' : f === 'unread' ? 'Non lues' : 'Lues'}
                </button>
              ))}
              <button type="button" onClick={resetFilters} style={{ padding: '4px 10px', borderRadius: 999, border: '1px solid var(--line)', background: 'var(--surface)', cursor: 'pointer', fontSize: 12 }}>
                Réinitialiser
              </button>
            </div>
          </div>

          {creating ? (
            <form onSubmit={create} style={{ marginTop: 12, display: 'grid', gap: 10 }}>
              {createError ? <Alert kind="error">{createError}</Alert> : null}
              <Input label="Objet (facultatif)" value={form.subject} onChange={(value) => setForm((current) => ({ ...current, subject: value }))} />
              {isAdmin ? (
                <>
                  <label className="field">
                    <span>Contacter un acteur interne *</span>
                    <select value={createRecipient} onChange={(event) => setCreateRecipient(event.target.value)}>
                      <option value="">Choisir un interlocuteur</option>
                      {contacts.map((contact) => (
                        <option key={contact.publicId} value={contact.publicId}>
                          {contact.name} — {contact.roleLabel}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="cp-btn cp-btn--secondary cp-btn--sm"
                    onClick={() => { setContactAll(true); setCreateRecipient(''); }}
                    style={{ justifySelf: 'start' }}
                  >
                    Contacter Agents
                  </button>
                </>
              ) : null}
              <Input label="Référence demande (REQ-…, facultatif)" value={form.requestPublicId} onChange={(value) => setForm((current) => ({ ...current, requestPublicId: value }))} />
              <Input label="Référence mission (MSI-…, facultatif)" value={form.missionPublicId} onChange={(value) => setForm((current) => ({ ...current, missionPublicId: value }))} />
              <Textarea label="Premier message (facultatif)" value={form.initialMessage} onChange={(value) => setForm((current) => ({ ...current, initialMessage: value }))} rows={3} />
              <Button type="submit" disabled={creatingBusy}>Ouvrir la conversation</Button>
            </form>
          ) : null}

          <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
            {conversations.length === 0 ? (
              <Empty> Aucune conversation pour le moment. </Empty>
            ) : (
              conversations.map((conversation) => (
                <div
                  key={conversation.publicId}
                  style={{
                    display: 'flex', alignItems: 'stretch', gap: 6, borderRadius: 12,
                    border: conversation.publicId === selected ? '1px solid var(--primary)' : '1px solid var(--line)',
                    background: conversation.publicId === selected ? 'var(--primary-soft)' : 'var(--surface)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => { setSelected(conversation.publicId); setInfo(''); }}
                    style={{
                      flex: 1, textAlign: 'left', padding: '11px 12px', cursor: 'pointer',
                      background: 'transparent', border: 'none', color: 'var(--text)', borderRadius: 12,
                    }}
                  >
                    <strong style={{ display: 'block', fontSize: 13.5 }}>{conversation.subject}</strong>
                    <span style={{ display: 'block', fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>
                      {conversation.requestPublicId ? `Demande ${conversation.requestPublicId}` : ''}
                      {conversation.missionPublicId ? `Mission ${conversation.missionPublicId}` : ''}
                      {' · '}{conversation.messageCount ?? 0} message(s)
                    </span>
                  </button>
                  <button
                    type="button"
                    className="msg-delete-conv"
                    title="Supprimer la conversation"
                    aria-label={`Supprimer la conversation ${conversation.subject}`}
                    onClick={() => void removeConversation(conversation.publicId, conversation.subject)}
                    style={{
                      border: 'none', background: 'transparent', cursor: 'pointer',
                      padding: '0 10px', color: 'var(--danger, #dc2626)',
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>

        <section className="card" style={{ margin: 0, minHeight: 460, display: 'flex', flexDirection: 'column' }}>
          {!active ? (
            <Empty>
              <MessageSquare size={22} /> Sélectionnez une conversation ou ouvrez-en une nouvelle.
            </Empty>
          ) : (
            <>
              <header style={{ borderBottom: '1px solid var(--line)', paddingBottom: 12 }}>
                <h2 style={{ margin: 0, fontSize: 16 }}>{active.subject}</h2>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
                  {active.requestPublicId ? <>Demande <Link to={`/demandes/${active.requestPublicId}`}>{active.requestPublicId}</Link> · </> : null}
                  {active.missionPublicId ? <>Mission <Link to={`/missions/${active.missionPublicId}`}>{active.missionPublicId}</Link> · </> : null}
                  ouverte le {formatDateTime(active.createdAt)}
                </p>
              </header>

              {selectedMessages.size > 0 ? (
                <div className="msg-bulk-bar">
                  <span>{selectedMessages.size} message(s) sélectionné(s)</span>
                  <button type="button" className="msg-tool msg-tool--danger" disabled={deletingMessages} onClick={() => void deleteSelectedMessages()}>
                    <Trash2 size={14} /> {deletingMessages ? 'Suppression…' : 'Supprimer la sélection'}
                  </button>
                  <button type="button" className="msg-tool" onClick={() => setSelectedMessages(new Set())}>
                    Annuler
                  </button>
                </div>
              ) : null}

              <div style={{ flex: 1, overflow: 'auto', display: 'grid', gap: 10, padding: '14px 0' }}>
                {loadingThread ? (
                  <Spinner label="Chargement des messages…" />
                ) : messages.length === 0 ? (
                  <Empty>Aucun message. Écrivez le premier.</Empty>
                ) : (
                  messages.map((message) => {
                    const mine = message.senderPublicId === user?.publicId;
                    const canEdit = canEditMessage(message);
                    const isEditing = editing === message.id;
                    return (
                      <article
                        key={message.id}
                        style={{
                          justifySelf: mine ? 'end' : 'start', maxWidth: '82%',
                          padding: '10px 13px', borderRadius: 14,
                          background: message.isInternal ? 'rgba(217,119,6,.12)' : mine ? 'var(--primary)' : 'var(--surface2)',
                          color: mine && !message.isInternal ? '#fff' : 'var(--text)',
                          border: '1px solid var(--line)',
                        }}
                      >
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, opacity: 0.8 }}>
                          <input
                            type="checkbox"
                            aria-label="Sélectionner ce message"
                            checked={selectedMessages.has(message.id)}
                            onChange={(event) => {
                              setSelectedMessages((current) => {
                                const next = new Set(current);
                                if (event.target.checked) next.add(message.id);
                                else next.delete(message.id);
                                return next;
                              });
                            }}
                            style={{ cursor: 'pointer' }}
                          />
                          {message.isInternal ? <ShieldCheck size={12} /> : null}
                          <strong>{message.senderPublicId ?? 'Système'}</strong>
                          <span>{formatDateTime(message.createdAt)}</span>
                          {message.isInternal ? <span>note interne</span> : null}
                        </div>
                        {isEditing ? (
                          <div style={{ marginTop: 6 }}>
                            <textarea
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              rows={2}
                              style={{ width: '100%', borderRadius: 8, border: '1px solid var(--line)', padding: 8, fontSize: 13 }}
                            />
                            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                              <button type="button" onClick={() => void editMessage(message.id, editDraft)} style={{ fontSize: 11 }}>Enregistrer</button>
                              <button type="button" onClick={() => { setEditing(null); setEditDraft(''); }} style={{ fontSize: 11 }}>Annuler</button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {message.body ? (
                              <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', fontSize: 13.5 }}>{message.body}</p>
                            ) : null}
                            {message.attachments?.length ? (
                              <MessageAttachments conversationPublicId={active.publicId} attachments={message.attachments} />
                            ) : null}
                            {message.editedAt ? (
                              <div style={{ fontSize: 10, opacity: 0.7, marginTop: 4, textAlign: 'right' }}>Modifié</div>
                            ) : null}
                          </>
                        )}
                        {canEdit && !isEditing ? (
                          <div style={{ marginTop: 6, fontSize: 10, color: 'var(--muted)', textAlign: 'right' }}>
                            <button
                              type="button"
                              onClick={() => { setEditing(message.id); setEditDraft(message.body); }}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 10, color: 'inherit' }}
                            >
                              Modifier
                            </button>
                          </div>
                        ) : null}
                      </article>
                    );
                  })
                )}
              </div>

              <form onSubmit={send} style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={3}
                  placeholder={isAgent ? 'Répondre au client ou ajouter une note interne…' : 'Écrire un message…'}
                  style={{
                    width: '100%', borderRadius: 12, border: '1px solid var(--line)',
                    background: 'var(--surface)', color: 'var(--text)', padding: 12,
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-start', gap: 10, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
                  {isAgent ? (
                    <label style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 12.5, color: 'var(--muted)' }}>
                      <input type="checkbox" checked={internal} onChange={(event) => setInternal(event.target.checked)} />
                      Note interne (non visible par le client)
                    </label>
                  ) : <span />}
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginRight: 8 }}>
                    {['😀', '😁', '😂', '🤣', '😊', '😋', '😎', '😍', '😘', '🥰', '😜', '😝', '😞', '😢', '😭', '😤', '😡', '😱', '😲', '😳'].map((emoji) => (
                      <button
                        key={emoji}
                        style={{ padding: '4px 8px', fontSize: 14, borderRadius: 12, border: '1px solid var(--line)', background: emoji === emoji ? 'var(--primary)' : 'var(--surface)', color: '#fff', cursor: 'pointer' }}
                        onClick={() => setEmoji(emoji)}
                      />
                    ))}
                  </div>
                  {pendingFiles.length ? (
                    <div className="msg-pending">
                      {pendingFiles.map((file) => (
                        <span key={file.filePublicId} className="msg-pending__item">
                          {file.kind === 'image' ? '🖼️' : file.kind === 'audio' ? '🎤' : '📄'} {file.name}
                          <button
                            type="button"
                            aria-label={`Retirer ${file.name}`}
                            onClick={() => setPendingFiles((current) => current.filter((item) => item.filePublicId !== file.filePublicId))}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <label
                    className="msg-tool"
                    title="Joindre une image, un PDF ou un audio"
                  >
                    <input
                      type="file"
                      hidden
                      multiple
                      disabled={attaching}
                      accept="image/png,image/jpeg,image/webp,application/pdf,audio/*"
                      onChange={(event) => { void uploadFiles(event.target.files); event.target.value = ''; }}
                    />
                    <Paperclip size={16} /> {attaching ? 'Envoi…' : 'Joindre'}
                  </label>
                  {recording ? (
                    <button type="button" className="msg-tool msg-tool--danger" onClick={stopRecording}>
                      <Square size={14} /> Arrêter ({recordSeconds}s)
                    </button>
                  ) : (
                    <button type="button" className="msg-tool" onClick={() => void startRecording()} title="Enregistrer un message vocal">
                      <Mic size={16} /> Vocal
                    </button>
                  )}
                  {canAttach && active.requestPublicId ? (
                    <label
                      className="msg-tool"
                      title="Joindre un document au dossier lié à cette conversation"
                    >
                      <input
                        type="file"
                        hidden
                        disabled={attaching}
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        onChange={(event) => void attachDocument(event.target.files)}
                      />
                      📎 Dossier
                    </label>
                  ) : null}
                  <Button type="submit" disabled={sending || (!draft.trim() && pendingFiles.length === 0)}>
                    <Send size={15} /> {sending ? 'Envoi…' : 'Envoyer'}
                  </Button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </>
  );
}
