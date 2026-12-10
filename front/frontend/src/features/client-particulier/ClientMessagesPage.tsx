// Messages — échanges avec l'agent chargé du dossier, liés aux demandes et missions.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, MessageSquare, Pencil, Plus, Send, ShieldCheck, Smile, Trash2, X } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import {
  missionsApi,
  requestsApi,
  supportApi,
  type ConversationItem,
  type ConversationMessage,
  type MissionDetail,
  type RequestItem,
} from '../../api/endpoints';
import {
  CAlert,
  CEmpty,
  CModal,
  CPageHead,
  CPanel,
  CSpinner,
  errorMessage,
  formatDateTime,
} from './client-ui';
import { MessageAttachments, MessagePollCard } from '../../components/messaging/MessagingExtras';

const SEEN_KEY = 'ab_cp_conv_seen';

/** Sélection courte d'émojis, insérée à la fin du brouillon. */
const EMOJIS = [
  '😀', '😊', '🙂', '😉', '😍', '👍', '👏', '🙏', '💪', '✅',
  '📎', '📅', '⏰', '📍', '💼', '📄', '💰', '🔔', '⚠️', '❓',
  '❤️', '🎉', '👌', '🤝', '🙌', '😅', '😮', '😢', '🔥', '⭐',
];

function readSeen(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

export function ClientMessagesPage({ hideEyebrow = false }: { hideEyebrow?: boolean } = {}) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [seen, setSeen] = useState<Record<string, number>>(() => readSeen());
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [creatingBusy, setCreatingBusy] = useState(false);
  const [form, setForm] = useState({ subject: '', requestPublicId: '', missionPublicId: '', initialMessage: '' });
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ConversationMessage | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteCountdown, setDeleteCountdown] = useState(3);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  // Compte à rebours de 3 s avant suppression effective d'un message.
  useEffect(() => {
    if (!deleteTarget) {
      setDeleteCountdown(3);
      return;
    }
    setDeleteCountdown(3);
    const interval = window.setInterval(() => {
      setDeleteCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          // Déclenchement automatique après le compte à rebours.
          void confirmDelete();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deleteTarget]);

  const loadConversations = useCallback(async () => {
    try {
      const list = await supportApi.conversations();
      const items = Array.isArray(list) ? list : [];
      setConversations(items);
      setSelected((current) => current ?? items[0]?.publicId ?? null);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'La messagerie est indisponible.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadThread = useCallback(async (publicId: string) => {
    setThreadLoading(true);
    try {
      const list = await supportApi.messages(publicId);
      setMessages(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(errorMessage(err, 'Conversation introuvable.'));
    } finally {
      setThreadLoading(false);
    }
  }, []);

  useEffect(() => { void loadConversations(); }, [loadConversations]);

  // Chargement des dossiers pour rattacher une nouvelle conversation.
  useEffect(() => {
    const reqP = requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null);
    const misP = missionsApi.list({ page: 1, pageSize: 100 }).catch(() => null);
    void Promise.all([reqP, misP]).then(([r, m]) => {
      setRequests(r ? (Array.isArray(r) ? r : r.items ?? []) : []);
      setMissions(m ? (Array.isArray(m) ? m : m.items ?? []) : []);
    });
  }, []);

  useEffect(() => {
    if (!selected) return;
    void loadThread(selected);
    const timer = window.setInterval(() => void loadThread(selected), 15000);
    return () => window.clearInterval(timer);
  }, [selected, loadThread]);

  useEffect(() => {
    if (!selected) return;
    const conv = conversations.find((c) => c.publicId === selected);
    if (!conv) return;
    const next = { ...readSeen(), [selected]: conv.messageCount };
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    setSeen(next);
  }, [selected, conversations]);

  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const active = useMemo(
    () => conversations.find((c) => c.publicId === selected) ?? null,
    [conversations, selected],
  );

  const filteredConversations = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return conversations;
    return conversations.filter((c) =>
      [c.subject, c.requestPublicId ?? '', c.missionPublicId ?? '', c.lastMessage ?? ''].some((v) => v.toLowerCase().includes(needle)),
    );
  }, [conversations, search]);

  const unreadOf = (conv: ConversationItem) => Math.max(0, (conv.messageCount ?? 0) - (seen[conv.publicId] ?? 0));

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || !draft.trim()) return;
    setSending(true);
    setError('');
    setInfo('');
    try {
      await supportApi.postMessage(active.publicId, { body: draft.trim() });
      setDraft('');
      setInfo('Message envoyé.');
      await loadThread(active.publicId);
      await loadConversations();
    } catch (err) {
      setError(errorMessage(err, 'Envoi impossible.'));
    } finally {
      setSending(false);
    }
  };

  const startEdit = (m: ConversationMessage) => {
    setEditingId(m.id);
    setEditDraft(m.body);
    setEmojiOpen(false);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditDraft('');
  };

  const saveEdit = async () => {
    if (!active || editingId === null || !editDraft.trim()) return;
    setEditBusy(true);
    setError('');
    setInfo('');
    try {
      await supportApi.editMessage(active.publicId, editingId, editDraft.trim());
      cancelEdit();
      setInfo('Message modifié.');
      await loadThread(active.publicId);
    } catch (err) {
      setError(errorMessage(err, 'Modification impossible (délai de 15 minutes dépassé).'));
    } finally {
      setEditBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!active || !deleteTarget) return;
    setDeleteBusy(true);
    setError('');
    setInfo('');
    try {
      await supportApi.deleteMessage(active.publicId, deleteTarget.id);
      if (editingId === deleteTarget.id) cancelEdit();
      setDeleteTarget(null);
      setInfo('Message supprimé.');
      await loadThread(active.publicId);
      await loadConversations();
    } catch (err) {
      setError(errorMessage(err, 'Suppression impossible.'));
    } finally {
      setDeleteBusy(false);
    }
  };

  const attachDocument = async (fileList: FileList | null) => {
    if (!active?.requestPublicId || !fileList || fileList.length === 0) return;
    setAttaching(true);
    setError('');
    setInfo('');
    try {
      const uploaded = await requestsApi.uploadAttachment(active.requestPublicId, fileList[0]);
      await supportApi.postMessage(active.publicId, {
        body: `Document joint au dossier : ${uploaded.originalName} (pièce ${uploaded.filePublicId}).`,
      });
      setInfo('Document joint au dossier et signalé dans la conversation.');
      await loadThread(active.publicId);
      await loadConversations();
    } catch (err) {
      setError(errorMessage(err, 'Envoi du document impossible.'));
    } finally {
      setAttaching(false);
    }
  };

  const insertEmoji = (emoji: string) => {
    setDraft((current) => `${current}${emoji}`);
    draftRef.current?.focus();
  };

  const create = async () => {
    setCreateError('');
    if (form.initialMessage.trim().length < 4 && form.subject.trim().length < 4) {
      setCreateError('Écrivez un premier message ou un objet de 4 caractères minimum.');
      return;
    }
    setCreatingBusy(true);
    try {
      const created = await supportApi.createConversation({
        subject: form.subject.trim() || (form.initialMessage.trim().slice(0, 60) || 'Nouvelle conversation'),
        ...(form.requestPublicId ? { requestPublicId: form.requestPublicId } : {}),
        ...(form.missionPublicId ? { missionPublicId: form.missionPublicId } : {}),
        ...(form.initialMessage.trim() ? { initialMessage: form.initialMessage.trim() } : {}),
      });
      setForm({ subject: '', requestPublicId: '', missionPublicId: '', initialMessage: '' });
      setCreating(false);
      setInfo('Conversation ouverte. L’agent en charge du dossier peut vous répondre.');
      await loadConversations();
      setSelected(created.publicId);
    } catch (err) {
      setCreateError(errorMessage(err, 'Création impossible.'));
    } finally {
      setCreatingBusy(false);
    }
  };

  if (loading) return <CSpinner label="Chargement de la messagerie…" />;

  return (
    <>
      <CPageHead
        eyebrow={hideEyebrow ? undefined : 'Échanges'}
        title="Messages"
        subtitle="Échangez directement avec l'agent chargé de votre dossier. Chaque message est horodaté et conservé."
        actions={<button type="button" className="cp-btn cp-btn--primary" onClick={() => setCreating(true)}><Plus size={16} /> Nouvelle conversation</button>}
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {info ? <CAlert kind="success">{info}</CAlert> : null}

      <div className="cp-chat">
        <aside className="cp-card" style={{ padding: 12 }}>
          <div className="cp-between" style={{ marginBottom: 10 }}>
            <strong style={{ fontSize: 13.4 }}>Conversations</strong>
            <span className="cp-hint">{conversations.length}</span>
          </div>
          <input
            className="cp-input"
            style={{ marginBottom: 8 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une conversation…"
          />
          <div className="cp-chat__list">
            {filteredConversations.length === 0 ? (
              <CEmpty icon={MessageSquare}>Aucune conversation pour le moment.</CEmpty>
            ) : filteredConversations.map((c) => {
              const unread = unreadOf(c);
              return (
                <button
                  key={c.publicId}
                  type="button"
                  className={`cp-chat__item${c.publicId === selected ? ' is-active' : ''}`}
                  onClick={() => { setSelected(c.publicId); setInfo(''); }}
                >
                  <strong>{c.subject}{unread > 0 ? <span className="cp-nav__count" style={{ marginLeft: 6 }}>{unread}</span> : null}</strong>
                  <small>
                    {c.lastMessage ? `${c.lastMessage.slice(0, 60)}${c.lastMessage.length > 60 ? '…' : ''}` : (c.requestPublicId ? `Demande ${c.requestPublicId}` : c.missionPublicId ? `Mission ${c.missionPublicId}` : 'Conversation')}
                  </small>
                  <small style={{ opacity: 0.7 }}>
                    {c.lastMessageAt ? new Date(c.lastMessageAt).toLocaleString('fr-FR') : ''}
                    {c.lastMessageAt ? ' · ' : ''}{c.messageCount} message(s)
                  </small>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="cp-card cp-chat__thread">
          {!active ? (
            <CEmpty icon={MessageSquare}>Sélectionnez une conversation ou ouvrez-en une nouvelle.</CEmpty>
          ) : (
            <>
              <div className="cp-card__head" style={{ margin: 0 }}>
                <div>
                  <h2>{active.subject}</h2>
                  <p>
                    {active.requestPublicId ? <>Demande <Link to={`/demandes/${active.requestPublicId}`}>{active.requestPublicId}</Link> · </> : null}
                    {active.missionPublicId ? <>Mission <Link to={`/missions/${active.missionPublicId}`}>{active.missionPublicId}</Link> · </> : null}
                    ouverte le {formatDateTime(active.createdAt)}
                  </p>
                </div>
                <div className="cp-chat__head-meta">
                  <span className="cp-badge cp-badge--info"><ShieldCheck size={11} /> Échange tracé</span>
                  <span className="cp-hint">{messages.length} message{messages.length > 1 ? 's' : ''}</span>
                </div>
              </div>

              <div className="cp-chat__messages">
                {threadLoading && messages.length === 0 ? <CSpinner label="Chargement…" /> : null}
                {!threadLoading && messages.length === 0 ? <CEmpty icon={MessageSquare}>Aucun message. Écrivez le premier.</CEmpty> : null}
                {messages.map((m) => {
                  const mine = m.senderPublicId === user?.publicId;
                  const deleted = Boolean(m.deletedAt || m.deleted);
                  const editable = mine && !deleted && Boolean(Number(m.isEditable ?? 0));
                  const editing = editingId === m.id;
                  // Nom réel de l'interlocuteur (vendeur, agent ou prestataire) :
                  // aucun libellé générique ne remplace l'identité de l'expéditeur.
                  const authorName = mine
                    ? 'Vous'
                    : m.senderBusinessName?.trim()
                      || `${m.senderFirstName ?? ''} ${m.senderLastName ?? ''}`.trim()
                      || 'Interlocuteur';
                  const authorInitials = mine
                    ? 'Vous'
                    : authorName
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((part) => part[0])
                        .join('')
                        .toUpperCase();
                  return (
                    <article key={m.id} className={`cp-msg${mine ? ' is-mine' : ''}${editing ? ' is-editing' : ''}`}>
                      <div className="cp-msg__avatar" aria-hidden="true">
                        {authorInitials}
                      </div>
                      <div className="cp-msg__content">
                        <div className="cp-msg__meta">
                          <strong>{authorName}</strong>
                          <span>{formatDateTime(m.createdAt)}</span>
                        </div>
                        {editing ? (
                          <div className="cp-msg__edit">
                            <textarea
                              className="cp-textarea"
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              rows={3}
                              maxLength={5000}
                              aria-label="Modifier le message"
                              autoFocus
                            />
                            <div className="cp-msg__edit-actions">
                              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={cancelEdit} disabled={editBusy}>
                                <X size={14} /> Annuler
                              </button>
                              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void saveEdit()} disabled={editBusy || !editDraft.trim()}>
                                <Check size={14} /> {editBusy ? 'Enregistrement…' : 'Enregistrer'}
                              </button>
                            </div>
                          </div>
                        ) : deleted ? (
                          <p className="cp-msg__body" style={{ fontStyle: 'italic', opacity: 0.75 }}>Message supprimé</p>
                        ) : (
                          <>
                            {m.kind === 'poll' && m.poll ? (
                              <MessagePollCard
                                conversationPublicId={active.publicId}
                                poll={m.poll}
                                onVoted={() => void loadThread(active.publicId)}
                              />
                            ) : (
                              <>
                                <p className="cp-msg__body">{m.body}</p>
                                <MessageAttachments
                                  conversationPublicId={active.publicId}
                                  attachments={m.attachments}
                                />
                              </>
                            )}
                          </>
                        )}
                        {m.editedAt && !deleted ? <span className="cp-msg__edited">Message modifié</span> : null}
                        {mine && !editing && !deleted ? (
                          <div className="cp-msg__actions">
                            {editable ? (
                              <button type="button" className="cp-msg__action" onClick={() => startEdit(m)} title="Modifier ce message" aria-label="Modifier ce message">
                                <Pencil size={12} /> Modifier
                              </button>
                            ) : null}
                            <button type="button" className="cp-msg__action cp-msg__action--danger" onClick={() => setDeleteTarget(m)} title="Supprimer ce message" aria-label="Supprimer ce message">
                              <Trash2 size={12} /> Supprimer
                            </button>
                          </div>
                        ) : null}
                        {mine && editable && !editing ? (
                          <span className="cp-msg__hint">Modifiable pendant 15 minutes</span>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
                <div ref={messagesEnd} />
              </div>

              <form className="cp-chat__compose" onSubmit={send}>
                <div className="cp-chat__input-wrap">
                  <button
                    type="button"
                    className="cp-chat__emoji-btn"
                    onClick={() => setEmojiOpen((v) => !v)}
                    aria-label="Insérer un émoji"
                    aria-expanded={emojiOpen}
                    title="Émojis"
                  >
                    <Smile size={17} />
                  </button>
                  {emojiOpen ? (
                    <div className="cp-emoji-panel" role="dialog" aria-label="Choisir un émoji">
                      {EMOJIS.map((emoji) => (
                        <button key={emoji} type="button" onClick={() => insertEmoji(emoji)} aria-label={`Insérer ${emoji}`}>
                          {emoji}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <textarea
                    ref={draftRef}
                    className="cp-textarea cp-chat__textarea"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        void send(e as unknown as React.FormEvent);
                      }
                    }}
                    placeholder="Écrire un message à l’agent…"
                    aria-label="Votre message"
                    maxLength={5000}
                    rows={4}
                  />
                </div>
                <div className="cp-chat__compose-row">
                  <span className="cp-hint">Ctrl + Entrée pour envoyer · 15 minutes pour modifier un message.</span>
                  <div className="cp-row" style={{ gap: 8 }}>
                    {active?.requestPublicId ? (
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: attaching ? 'wait' : 'pointer', color: 'var(--cl-muted)' }}>
                        <input type="file" hidden disabled={attaching} accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => void attachDocument(e.target.files)} />
                        📎 {attaching ? 'Envoi…' : 'Joindre'}
                      </label>
                    ) : null}
                    <span className="cp-hint">{draft.length}/5000</span>
                    <button type="submit" className="cp-btn cp-btn--primary" disabled={sending || !draft.trim()}>
                      <Send size={15} /> {sending ? 'Envoi…' : 'Envoyer'}
                    </button>
                  </div>
                </div>
              </form>
            </>
          )}
        </section>
      </div>

      <CModal
        open={Boolean(deleteTarget)}
        title="Supprimer ce message"
        subtitle="Cette action est définitive pour vous et pour votre interlocuteur."
        onClose={() => { if (!deleteBusy) setDeleteTarget(null); }}
        footer={<>
          <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setDeleteTarget(null)} disabled={deleteBusy}>Annuler</button>
          <button type="button" className="cp-btn cp-btn--danger" onClick={() => void confirmDelete()} disabled={deleteBusy}>
            <Trash2 size={14} /> {deleteBusy ? 'Suppression…' : `Supprimer (${deleteCountdown})`}
          </button>
        </>}
      >
        {deleteTarget ? <p className="cp-msg__delete-preview">« {deleteTarget.body} »</p> : null}
      </CModal>

      <CModal
        open={creating}
        title="Nouvelle conversation"
        subtitle="Rattachez votre message à un dossier pour un suivi précis."
        onClose={() => setCreating(false)}
        footer={<>
          <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setCreating(false)}>Annuler</button>
          <button type="button" className="cp-btn cp-btn--primary" disabled={creatingBusy || (form.subject.trim().length < 4 && form.initialMessage.trim().length < 4)} onClick={() => void create()}>{creatingBusy ? 'Ouverture…' : 'Ouvrir la conversation'}</button>
        </>}
      >
        {createError ? <CAlert kind="error">{createError}</CAlert> : null}
        <form onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <label className="cp-field">
            <span>Objet (facultatif)</span>
            <input className="cp-input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Ex. : Précision sur ma demande" />
          </label>
          <div className="cp-form-grid">
            <label className="cp-field">
              <span>Demande concernée (facultatif)</span>
              <select className="cp-select" value={form.requestPublicId} onChange={(e) => setForm({ ...form, requestPublicId: e.target.value, missionPublicId: '' })}>
                <option value="">Aucune</option>
                {requests.map((r) => <option key={r.publicId} value={r.publicId}>{r.reference} · {r.title}</option>)}
              </select>
            </label>
            <label className="cp-field">
              <span>Mission concernée (facultatif)</span>
              <select className="cp-select" value={form.missionPublicId} onChange={(e) => setForm({ ...form, missionPublicId: e.target.value, requestPublicId: '' })}>
                <option value="">Aucune</option>
                {missions.map((m) => <option key={m.publicId} value={m.publicId}>{m.publicId} · {m.title || 'Prestation'}</option>)}
              </select>
            </label>
          </div>
          <label className="cp-field">
            <span>Premier message *</span>
            <textarea className="cp-textarea" rows={4} value={form.initialMessage} onChange={(e) => setForm({ ...form, initialMessage: e.target.value })} placeholder="Décrivez votre question…" required />
          </label>
        </form>
        <CPanel title="Bon à savoir">
          <p className="cp-hint">Votre message est visible par l'agent affecté au dossier et par vous-même uniquement. Les réponses apparaissent dans cette conversation.</p>
        </CPanel>
      </CModal>
    </>
  );
}
