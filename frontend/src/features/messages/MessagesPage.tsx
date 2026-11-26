// Messagerie des dossiers (4.2 / 4.6) — échanges client ↔ agent, notes internes.
// Les conversations sont rattachées à une demande ou une mission ; l’agent affecté
// et le prestataire concerné sont ajoutés automatiquement par le serveur.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Send, ShieldCheck } from 'lucide-react';
import { ApiError } from '../../api/client';
import { supportApi, type ConversationItem, type ConversationMessage } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Button, Empty, Input, PageHeader, Spinner, Textarea } from '../../components/ui';
import { formatDateTime } from '../../common/format';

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
  const [editing, setEditing] = useState<string | null>(null);
  const [emoji, setEmoji] = useState('');
  const emojiHistory = useRef<Set<string>>(new Set());
  const editTimeoutRefs = useRef<Record<string, NodeJS.Timeout>>({});

  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ subject: '', requestPublicId: '', missionPublicId: '', initialMessage: '' });
  const [createError, setCreateError] = useState('');
  const [creatingBusy, setCreatingBusy] = useState(false);

  const isAgent = can('ticket.handle', 'request.assign', 'mission.view_all');

  const loadConversations = useCallback(async () => {
    try {
      const list = await supportApi.conversations();
      const items = Array.isArray(list) ? list : [];
      setConversations(items);
      setSelected((current) => current ?? items[0]?.publicId ?? null);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'La messagerie est indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadThread = useCallback(async (publicId: string) => {
    setLoadingThread(true);
    try {
      const list = await supportApi.messages(publicId);
      setMessages(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Conversation introuvable.');
    } finally {
      setLoadingThread(false);
    }
  }, []);

  useEffect(() => { void loadConversations(); }, [loadConversations]);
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

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || !draft.trim()) return;
    setSending(true);
    setError('');
    setInfo('');
    try {
      await supportApi.postMessage(active.publicId, { body: `${draft.trim()} ${emoji}`, internal: isAgent && internal });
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

  // Vérifie si un message peut être modifié (dans les 5 minutes suivant l'envoi)
  const canEditMessage = (message: ConversationMessage) => {
    if (!message.isInternal && !message.senderPublicId) return false;
    const sentTime = new Date(message.createdAt).getTime();
    const now = new Date().getTime();
    const fiveMinutes = 5 * 60 * 1000;
    return now - sentTime <= fiveMinutes && message.senderPublicId === user?.publicId;
  };

  // Gère la modification d'un message (dans les 5 minutes)
  const editMessage = async (messageId: number, newBody: string) => {
    setEditing(null);
    try {
      await supportApi.editMessage(active!.publicId, messageId, newBody);
      await loadThread(active!.publicId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Modification refusée.');
    }
  };


  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreateError('');
    if (form.subject.trim().length < 4) {
      setCreateError('Indiquez un objet (4 caractères minimum).');
      return;
    }
    setCreatingBusy(true);
    try {
      const created = await supportApi.createConversation({
        subject: form.subject.trim(),
        ...(form.requestPublicId.trim() ? { requestPublicId: form.requestPublicId.trim() } : {}),
        ...(form.missionPublicId.trim() ? { missionPublicId: form.missionPublicId.trim() } : {}),
        ...(form.initialMessage.trim() ? { initialMessage: form.initialMessage.trim() } : {}),
      });
      setForm({ subject: '', requestPublicId: '', missionPublicId: '', initialMessage: '' });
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

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 320px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
        <aside className="card" style={{ margin: 0, padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 14.5 }}>Conversations</h2>
            <Button type="button" variant="secondary" onClick={() => setCreating((value) => !value)}>
              + Nouvelle
            </Button>
          </div>

          {creating ? (
            <form onSubmit={create} style={{ marginTop: 12, display: 'grid', gap: 10 }}>
              {createError ? <Alert kind="error">{createError}</Alert> : null}
              <Input label="Objet" value={form.subject} onChange={(value) => setForm((current) => ({ ...current, subject: value }))} required />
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
                <button
                  key={conversation.publicId}
                  type="button"
                  onClick={() => { setSelected(conversation.publicId); setInfo(''); }}
                  style={{
                    textAlign: 'left', padding: '11px 12px', borderRadius: 12, cursor: 'pointer',
                    border: conversation.publicId === selected ? '1px solid var(--primary)' : '1px solid var(--line)',
                    background: conversation.publicId === selected ? 'var(--primary-soft)' : 'var(--surface)',
                    color: 'var(--text)',
                  }}
                >
                  <strong style={{ display: 'block', fontSize: 13.5 }}>{conversation.subject}</strong>
                  <span style={{ display: 'block', fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>
                    {conversation.requestPublicId ? `Demande ${conversation.requestPublicId}` : ''}
                    {conversation.missionPublicId ? `Mission ${conversation.missionPublicId}` : ''}
                    {' · '}{conversation.messageCount ?? 0} message(s)
                  </span>
                </button>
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

              <div style={{ flex: 1, overflow: 'auto', display: 'grid', gap: 10, padding: '14px 0' }}>
                {loadingThread ? (
                  <Spinner label="Chargement des messages…" />
                ) : messages.length === 0 ? (
                  <Empty>Aucun message. Écrivez le premier.</Empty>
                ) : (
                  messages.map((message) => {
                    const mine = message.senderPublicId === user?.publicId;
                    const canEdit = canEditMessage(message);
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
                          {message.isInternal ? <ShieldCheck size={12} /> : null}
                          <strong>{message.senderPublicId ?? 'Système'}</strong>
                          <span>{formatDateTime(message.createdAt)}</span>
                          {message.isInternal ? <span>note interne</span> : null}
                          {canEdit && <span style={{ color: 'var(--primary)', fontSize: 10, marginLeft: 4 }}>Modifiable</span>}
                        </div>
                        <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', fontSize: 13.5 }}>{message.body}</p>
                        {canEdit && (
                          <div style={{ marginTop: 6, fontSize: 10, color: 'var(--muted)' }}>
                            <small>Modifier <em>(dans les 5 min)</em></small> | <small>Supprimer</small>
                          </div>
                        )}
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
                  <Button type="submit" disabled={sending || !draft.trim()}>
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
