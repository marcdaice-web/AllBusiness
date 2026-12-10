// Messagerie des dossiers — poste de travail de l'agent du centre d'appel.
// Trois usages concrets : lire les échanges rattachés aux dossiers, préparer
// (puis annuler avant envoi) une réponse, et corriger un message déjà envoyé
// pendant les quinze minutes qui suivent son envoi. La fenêtre de modification
// est contrôlée côté serveur ; l'interface ne fait que la refléter.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { Link, useLocation } from 'react-router-dom';
import { Check, FolderOpen, MessageSquare, Paperclip, Pencil, RotateCcw, Search, Send, Trash2, X } from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  requestsApi,
  supportApi,
  type ConversationItem,
  type ConversationMessage,
  type RequestItem,
} from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDate, formatDateTime, statusLabel } from '../../common/format';
import { AgentEmpty, AgentPageHead, AgentSpinner } from './agent-ui';

/** Durée pendant laquelle un message envoyé reste modifiable. */
const EDIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_LENGTH = 5000;

function initials(value: string): string {
  const parts = value.replace(/[^\p{L}\s'-]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AB';
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase();
}

function shortTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return sameDay
    ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}

function dayLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Aujourd’hui';
  if (date.toDateString() === yesterday.toDateString()) return 'Hier';
  return formatDate(value);
}

function minutesLeft(createdAt: string): number {
  const created = new Date(createdAt).getTime();
  if (Number.isNaN(created)) return 0;
  return Math.max(0, Math.ceil((created + EDIT_WINDOW_MS - Date.now()) / 60000));
}

export function AgentMessageriePage() {
  const { user, can } = useAuth();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [error, setError] = useState('');
  useAutoDismiss(error, setError);
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [dossierOpen, setDossierOpen] = useState(false);
  const [dossier, setDossier] = useState<RequestItem | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [periodFilter, setPeriodFilter] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const threadEnd = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const canAttach = can('request.update');
  /** Le responsable des opérations peut retirer un message inapproprié. */
  const canModerate = can('message.moderate');
  // Composant partagé agent / responsable des opérations : les liens internes
  // suivent l’espace courant au lieu de renvoyer systématiquement vers l’agent.
  const pathname = useLocation().pathname;
  const isOps = pathname.startsWith('/espace-operations');
  const isFinance = pathname.startsWith('/espace-finance');
  const requestPath = isOps
    ? '/espace-operations/dossiers?dossier='
    : isFinance
      ? '/espace-finance/operations-a-valider?dossier='
      : '/espace-agent/demandes/';

  const loadConversations = useCallback(async () => {
    try {
      const list = await supportApi.conversations();
      const items = Array.isArray(list) ? list : [];
      setConversations(items);
      setSelected((current) => current ?? items[0]?.publicId ?? null);
      setError('');
    } catch (err) {
      setConversations([]);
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
      setMessages([]);
    } finally {
      setLoadingThread(false);
    }
  }, []);

  const openDossier = async (publicId: string) => {
    setDossierOpen(true);
    if (dossier?.publicId === publicId) return;
    setDossierLoading(true);
    try {
      const list = await requestsApi.list({ page: 1, pageSize: 100 });
      const items = Array.isArray(list) ? list : list.items ?? [];
      setDossier(items.find((item) => item.publicId === publicId) ?? null);
    } catch {
      setDossier(null);
    } finally {
      setDossierLoading(false);
    }
  };

  // Retour automatique vers la messagerie depuis une mission (ou un dossier)
  // : le bouton renvoie l'agent sur l'onglet de messagerie.
  const goToMessenger = () => {
    setSelected(null);
    setDossierOpen(false);
    setDossier(null);
    setNotice('');
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => { void loadConversations(); }, [loadConversations]);

  useEffect(() => {
    if (!selected) return;
    setEditingId(null);
    setEditDraft('');
    void loadThread(selected);
    const timer = window.setInterval(() => void loadThread(selected), 15000);
    return () => window.clearInterval(timer);
  }, [selected, loadThread]);

  useEffect(() => {
    threadEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, editingId]);

  const ordered = useMemo(
    () =>
      conversations
        .slice()
        .sort(
          (a, b) =>
            new Date(b.lastMessageAt ?? b.createdAt).getTime() -
            new Date(a.lastMessageAt ?? a.createdAt).getTime(),
        ),
    [conversations],
  );

  const filteredConversations = useMemo(() => {
    const needle = appliedSearch.trim().toLowerCase();
    const cutoff = periodFilter
      ? Date.now() - Number(periodFilter) * 24 * 60 * 60 * 1000
      : null;
    return ordered.filter((c) => {
      if (typeFilter === 'request' && !c.requestPublicId) return false;
      if (typeFilter === 'mission' && !c.missionPublicId) return false;
      if (cutoff && new Date(c.lastMessageAt ?? c.createdAt).getTime() < cutoff) return false;
      if (!needle) return true;
      return `${c.subject} ${c.requestPublicId ?? ''} ${c.missionPublicId ?? ''} ${c.lastMessage ?? ''}`
        .toLowerCase()
        .includes(needle);
    });
  }, [ordered, appliedSearch, typeFilter, periodFilter]);

  const active = useMemo(
    () => conversations.find((conversation) => conversation.publicId === selected) ?? null,
    [conversations, selected],
  );

  // Regroupement par jour : lecture professionnelle des échanges longs.
  const groups = useMemo(() => {
    const result: { key: string; label: string; items: ConversationMessage[] }[] = [];
    for (const message of messages) {
      const key = (message.createdAt ?? '').slice(0, 10);
      const last = result[result.length - 1];
      if (last && last.key === key) last.items.push(message);
      else result.push({ key, label: dayLabel(message.createdAt), items: [message] });
    }
    return result;
  }, [messages]);

  const isMine = (message: ConversationMessage) =>
    Boolean(user?.publicId) && message.senderPublicId === user?.publicId;

  const isEditable = (message: ConversationMessage) =>
    isMine(message) && minutesLeft(message.createdAt) > 0;
  /** Son propre message, ou modération pour le responsable des opérations. */
  const canDelete = (message: ConversationMessage) => isMine(message) || canModerate;

  const authorOf = (message: ConversationMessage): string => {
    if (isMine(message)) return 'Vous';
    if (message.isInternal) return 'Note interne';
    const person = `${message.senderFirstName ?? ''} ${message.senderLastName ?? ''}`.trim();
    return person || 'Participant';
  };

  const selectConversation = (publicId: string) => {
    setSelected(publicId);
    setNotice('');
    setError('');
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || !draft.trim()) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      await supportApi.postMessage(active.publicId, { body: draft.trim() });
      setDraft('');
      setNotice('Message envoyé. Modifiable pendant 15 minutes.');
      await loadThread(active.publicId);
      await loadConversations();
      composerRef.current?.focus();
    } catch {
      setError('Envoi impossible.');
    } finally {
      setSending(false);
    }
  };

  /** Annule le message en cours de rédaction : rien n'est envoyé. */
  const cancelDraft = () => {
    setDraft('');
    setError('');
    setNotice('Brouillon annulé — aucun message envoyé.');
    composerRef.current?.focus();
  };

  const startEdit = (message: ConversationMessage) => {
    setEditingId(message.id);
    setEditDraft(message.body);
    setNotice('');
    setError('');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditDraft('');
  };

  const saveEdit = async (message: ConversationMessage) => {
    if (!active) return;
    const next = editDraft.trim();
    if (!next) {
      setError('Le message ne peut pas être vide.');
      return;
    }
    if (next === message.body) {
      cancelEdit();
      return;
    }
    setSavingEdit(true);
    setError('');
    try {
      await supportApi.editMessage(active.publicId, message.id, next);
      setEditingId(null);
      setEditDraft('');
      setNotice('Message modifié. La mention « Message modifié » reste visible.');
      await loadThread(active.publicId);
    } catch {
      setError('Modification impossible. Le délai de 15 minutes est peut-être dépassé.');
    } finally {
      setSavingEdit(false);
    }
  };

  /** Suppression définitive d'un message (ligne effacée côté serveur). */
  const removeMessage = async (message: ConversationMessage) => {
    if (!active) return;
    if (!window.confirm('Supprimer définitivement ce message ?')) return;
    setDeletingId(message.id);
    setError('');
    setNotice('');
    try {
      await supportApi.deleteMessage(active.publicId, message.id);
      setMessages((prev) => prev.filter((row) => row.id !== message.id));
      setNotice('Message supprimé définitivement.');
      await loadThread(active.publicId);
      await loadConversations();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible. Réessayez.');
    } finally {
      setDeletingId(null);
    }
  };

  const attachDocument = async (files: FileList | null) => {
    if (!active?.requestPublicId || !files || files.length === 0) return;
    setAttaching(true);
    setError('');
    setNotice('');
    try {
      const uploaded = await requestsApi.uploadAttachment(active.requestPublicId, files[0]);
      await supportApi.postMessage(active.publicId, {
        body: `Document joint au dossier : ${uploaded.originalName}.`,
      });
      setNotice('Document joint et signalé dans la conversation.');
      await loadThread(active.publicId);
      await loadConversations();
    } catch {
      setError('Envoi du document impossible.');
    } finally {
      setAttaching(false);
    }
  };

  if (loading) return <AgentSpinner label="Chargement de la messagerie…" />;

  return (
    <>
      <AgentPageHead
        title="Messagerie des dossiers"
        subtitle="Échanges professionnels avec les clients, rattachés à leurs dossiers et conservés dans l’historique."
      />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <div className="cp-toolbar ops-filter-bar ops-filter-bar--inline" style={{ ...(isOps ? { display: 'none' } : null), marginBottom: 14 }}>
        <label className="cp-field ops-filter-search">
          <span>Recherche rapide</span>
          <div className="ops-search-line">
            <input
              className="cp-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') setAppliedSearch(search); }}
              placeholder="Objet, référence de dossier ou contenu…"
            />
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setAppliedSearch(search)}>
              <Search size={14} /> Rechercher
            </button>
            <button
              type="button"
              className="cp-btn cp-btn--ghost cp-btn--sm"
              onClick={() => { setSearch(''); setAppliedSearch(''); setTypeFilter(''); setPeriodFilter(''); }}
            >
              <RotateCcw size={14} /> Réinitialiser
            </button>
          </div>
        </label>
        <label className="cp-field">
          <span>Type de dossier</span>
          <select className="cp-select" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
            <option value="">Tous les dossiers</option>
            <option value="request">Demandes</option>
            <option value="mission">Missions</option>
          </select>
        </label>
        <label className="cp-field">
          <span>Dernière activité</span>
          <select className="cp-select" value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)}>
            <option value="">Toutes les périodes</option>
            <option value="7">7 derniers jours</option>
            <option value="30">30 derniers jours</option>
            <option value="90">90 derniers jours</option>
          </select>
        </label>
      </div>

      <div className="agent-chat">
        <aside className="cp-card agent-chat__list" aria-label="Conversations">
          <div className="agent-chat__list-head">
            <div>
              <h2>Conversations</h2>
              <p>{conversations.length} dossier(s) avec échanges</p>
            </div>
          </div>
          <div className="agent-chat__items">
            {filteredConversations.length === 0 ? (
              <AgentEmpty title="Aucune conversation" hint="Les échanges liés aux dossiers apparaîtront ici." />
            ) : (
              filteredConversations.map((conversation) => (
                <button
                  key={conversation.publicId}
                  type="button"
                  className={`agent-chat__item${conversation.publicId === selected ? ' is-active' : ''}`}
                  onClick={() => selectConversation(conversation.publicId)}
                  aria-current={conversation.publicId === selected}
                >
                  <span className="agent-chat__avatar" aria-hidden="true">{initials(conversation.subject)}</span>
                  <span className="agent-chat__item-body">
                    <span className="agent-chat__item-top">
                      <strong>{conversation.subject}</strong>
                      <time>{shortTime(conversation.lastMessageAt ?? conversation.createdAt)}</time>
                    </span>
                    <span className="agent-chat__item-preview">
                      {conversation.lastMessage?.trim() || 'Aucun message pour le moment.'}
                    </span>
                    <span className="agent-chat__item-meta">
                      {conversation.requestPublicId
                        ? `Demande ${conversation.requestPublicId}`
                        : conversation.missionPublicId
                          ? `Mission ${conversation.missionPublicId}`
                          : 'Sans dossier'}
                      {' · '}{conversation.messageCount} message(s)
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>

        <section className="cp-card agent-chat__thread" aria-label="Conversation">
          {!active ? (
            <AgentEmpty title="Sélectionnez une conversation" hint="Choisissez un dossier pour consulter les échanges." />
          ) : (
            <>
              <header className="agent-chat__head">
                <span className="agent-chat__avatar is-lg" aria-hidden="true">{initials(active.subject)}</span>
                <div className="agent-chat__head-text">
                  <h2>{active.subject}</h2>
                  <p>
                    {active.requestPublicId ? (
                      <>Demande <Link to={`${requestPath}${active.requestPublicId}`}>{active.requestPublicId}</Link></>
                    ) : null}
                    {active.requestPublicId && active.missionPublicId ? ' · ' : null}
                    {active.missionPublicId ? `Mission ${active.missionPublicId}` : null}
                    {active.requestPublicId || active.missionPublicId ? ' · ' : null}
                    ouverte le {formatDateTime(active.createdAt)}
                  </p>
                </div>
              <div className="agent-chat__head-actions">
                {active.requestPublicId ? (
                  <button
                    type="button"
                    className="cp-btn cp-btn--secondary cp-btn--sm"
                    onClick={() => void openDossier(active.requestPublicId!)}
                  >
                    <FolderOpen size={14} /> Ouvrir le dossier
                  </button>
                ) : null}
                <button
                  type="button"
                  className="cp-btn cp-btn--ghost cp-btn--sm"
                  onClick={goToMessenger}
                  title="Retour à la messagerie"
                  aria-label="Retour à la messagerie"
                >
                  <RotateCcw size={13} /> Messagerie
                </button>
              </div>
            </header>

              {dossierOpen ? (
                <aside className="ops-mail-dossier" aria-label="Dossier en cours de consultation">
                  <div className="ops-mail-dossier__head">
                    <div>
                      <h3>{dossier?.reference ?? active.requestPublicId}</h3>
                      <small>{dossier ? statusLabel('request', dossier.status) : 'Chargement du dossier…'}</small>
                    </div>
                    <div className="ops-mail-dossier__actions">
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost cp-btn--sm"
                        onClick={goToMessenger}
                        title="Retour à la messagerie"
                        aria-label="Retour à la messagerie"
                      >
                        <RotateCcw size={13} /> Retour à la messagerie
                      </button>
                      <button
                        type="button"
                        className="cp-icon-btn"
                        onClick={() => setDossierOpen(false)}
                        aria-label="Fermer le dossier"
                        title="Fermer le dossier"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="ops-mail-dossier__body">
                    {dossierLoading ? <AgentSpinner label="Ouverture du dossier…" /> : null}
                    {!dossierLoading && !dossier ? <p className="cp-hint">Dossier introuvable.</p> : null}
                    {dossier ? (
                      <>
                        <h4>{dossier.title}</h4>
                        <p>{dossier.description}</p>
                        {dossier.constraintsText ? <p><strong>Contraintes :</strong> {dossier.constraintsText}</p> : null}
                        <p className="cp-hint">
                          {[dossier.clientFirstName, dossier.clientLastName].filter(Boolean).join(' ') || 'Client non renseigné'}
                          {dossier.location ? ` · ${dossier.location}` : ''}
                          {dossier.categoryName ? ` · ${dossier.categoryName}` : ''}
                        </p>
                      </>
                    ) : null}
                  </div>
                </aside>
              ) : null}

              <div className="agent-chat__messages">
                {loadingThread && messages.length === 0 ? <AgentSpinner label="Chargement des messages…" /> : null}
                {!loadingThread && messages.length === 0 ? (
                  <div className="cp-empty"><MessageSquare size={26} />Aucun message. Écrivez le premier.</div>
                ) : null}

                {groups.map((group) => (
                  <div key={group.key || group.label} className="agent-chat__day">
                    <div className="agent-chat__day-label"><span>{group.label}</span></div>
                    {group.items.map((message) => {
                      const mine = isMine(message);
                      const editing = editingId === message.id;
                      const left = minutesLeft(message.createdAt);
                      return (
                        <article
                          key={message.id}
                          className={`agent-chat__msg${mine ? ' is-mine' : ''}${message.isInternal ? ' is-internal' : ''}`}
                        >
                          <div className="agent-chat__msg-head">
                            <span className="agent-chat__msg-author">{authorOf(message)}</span>
                            <time>{shortTime(message.createdAt)}</time>
                            {message.isInternal ? <span className="agent-chat__tag">Note interne</span> : null}
                          </div>

                          {editing ? (
                            <div className="agent-chat__edit">
                              <textarea
                                className="cp-input"
                                rows={3}
                                value={editDraft}
                                autoFocus
                                maxLength={MAX_LENGTH}
                                onChange={(e) => setEditDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') cancelEdit();
                                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void saveEdit(message);
                                }}
                                aria-label="Modifier le message"
                              />
                              <div className="agent-chat__edit-bar">
                                <small>Encore {left} min pour modifier.</small>
                                <div className="agent-chat__edit-actions">
                                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={cancelEdit} disabled={savingEdit}>
                                    Annuler
                                  </button>
                                  <button
                                    type="button"
                                    className="cp-btn cp-btn--primary cp-btn--sm"
                                    onClick={() => void saveEdit(message)}
                                    disabled={savingEdit || !editDraft.trim()}
                                  >
                                    <Check size={14} /> {savingEdit ? 'Enregistrement…' : 'Enregistrer'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <>
                              <p className="agent-chat__msg-body">{message.body}</p>
                              {message.editedAt ? <span className="agent-chat__tag">Message modifié</span> : null}
                              {isEditable(message) || canDelete(message) ? (
                                <div className="agent-chat__msg-actions">
                                  {isEditable(message) ? (
                                    <button type="button" className="agent-chat__msg-action" onClick={() => startEdit(message)}>
                                      <Pencil size={12} /> Modifier
                                    </button>
                                  ) : null}
                                  {canDelete(message) ? (
                                    <button
                                      type="button"
                                      className="agent-chat__msg-action is-danger"
                                      onClick={() => void removeMessage(message)}
                                      disabled={deletingId === message.id}
                                      title="Supprimer définitivement ce message"
                                    >
                                      <Trash2 size={12} /> {deletingId === message.id ? 'Suppression…' : 'Supprimer'}
                                    </button>
                                  ) : null}
                                  {isEditable(message) ? <span className="agent-chat__msg-window">{left} min restantes</span> : null}
                                </div>
                              ) : null}
                            </>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ))}
                <div ref={threadEnd} />
              </div>

              <form className="agent-chat__composer" onSubmit={send}>
                <label className="agent-chat__composer-field">
                  <span className="cp-label">Votre message</span>
                  <textarea
                    ref={composerRef}
                    className="cp-input"
                    rows={3}
                    value={draft}
                    maxLength={MAX_LENGTH}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                        event.preventDefault();
                        void send(event);
                      }
                    }}
                    placeholder="Répondre au client — Ctrl + Entrée pour envoyer."
                    aria-label="Votre message"
                  />
                </label>
                <div className="agent-chat__composer-bar">
                  <div className="agent-chat__composer-tools">
                    {canAttach && active.requestPublicId ? (
                      <label className="cp-btn cp-btn--ghost cp-btn--sm agent-attach" title="Joindre un document au dossier">
                        <Paperclip size={14} />
                        {attaching ? 'Envoi…' : 'Joindre un document'}
                        <input
                          type="file"
                          hidden
                          disabled={attaching}
                          accept="image/png,image/jpeg,image/webp,application/pdf"
                          onChange={(event) => void attachDocument(event.target.files)}
                        />
                      </label>
                    ) : null}
                    <span className="agent-chat__counter">
                      {draft.length > 0 ? `${draft.length} / ${MAX_LENGTH}` : 'Aucun brouillon en cours'}
                    </span>
                  </div>
                  <div className="agent-chat__composer-actions">
                    <button
                      type="button"
                      className="cp-btn cp-btn--ghost cp-btn--sm"
                      onClick={cancelDraft}
                      disabled={sending || draft.length === 0}
                      title="Annuler le message avant son envoi"
                    >
                      <RotateCcw size={14} /> Annuler
                    </button>
                    <button type="submit" className="cp-btn cp-btn--primary cp-btn--sm" disabled={sending || !draft.trim()}>
                      <Send size={14} /> {sending ? 'Envoi…' : 'Envoyer'}
                    </button>
                  </div>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </>
  );
}
