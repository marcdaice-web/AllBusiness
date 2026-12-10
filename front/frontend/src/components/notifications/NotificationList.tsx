// Panneau complet de notifications pour toutes les interfaces client, agent et opérations.
// Contenu intégral, trois actions (lire, ouvrir + répondre, supprimer) + lien vers la messagerie.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell, Check, Eye, MessageSquare, Send, Trash2, X,
} from 'lucide-react';
import { notificationsApi, type NotificationItem } from '../../api/endpoints';

interface Props {
  open: boolean;
  onClose: () => void;
  items: NotificationItem[];
  readonlyTitle?: string;
  /** Affichage en pleine page (sans tiroir fixe ni arrière-plan). */
  inline?: boolean;
}

function senderLabel(n: NotificationItem): string {
  return n.senderLabel?.trim()
    ? n.senderLabel
    : 'ALL BUSINESS';
}

/** Repère le chemin de messagerie pour l’espace courant. */
function conversationPath(): string {
  const p = (typeof window !== 'undefined' ? window.location.pathname : '') ?? '';
  if (/^\/espace-agent\//.test(p)) return '/espace-agent/messages';
  if (/^\/espace-operations\//.test(p)) return '/espace-operations/messages';
  if (/^\/espace-client\//.test(p)) return '/espace-client/messages';
  return '/messages';
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const now = new Date();
  const withinDay = now.getTime() - d.getTime() < 24 * 3600 * 1000;
  if (withinDay) {
    return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
    + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function formatFull(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
    + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function NotificationList({ open, onClose, items, readonlyTitle = 'Notifications', inline = false }: Props) {
  const navigate = useNavigate();
  const [reading, setReading] = useState<NotificationItem | null>(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState('');
  const [replyConv, setReplyConv] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [flash, setFlash] = useState('');
  // Mises à jour optimistes : l’interface réagit même si le parent ne recharge pas.
  const [readIds, setReadIds] = useState<Set<number>>(() => new Set());
  const [removedIds, setRemovedIds] = useState<Set<number>>(() => new Set());
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visibleItems = useMemo(
    () => items.filter((n) => !removedIds.has(n.id)),
    [items, removedIds],
  );

  const isUnread = useCallback(
    (n: NotificationItem) => !readIds.has(n.id) && n.status !== 'delivered' && n.status !== 'read',
    [readIds],
  );

  const unread = useMemo(
    () => visibleItems.filter(isUnread).length,
    [visibleItems, isUnread],
  );

  const showFlash = useCallback((message: string) => {
    setFlash(message);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(''), 2600);
  }, []);

  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  const closeReading = useCallback(() => {
    setReading(null);
    setReply('');
    setReplyError('');
    setReplyConv(null);
    setNotice('');
  }, []);

  const syncOthers = useCallback(() => {
    window.dispatchEvent(new Event('ab-notifications-changed'));
  }, []);

  const markRead = useCallback(async (n: NotificationItem) => {
    setReadIds((prev) => new Set(prev).add(n.id));
    try {
      await notificationsApi.markRead(n.id);
    } catch {
      setReadIds((prev) => {
        const next = new Set(prev);
        next.delete(n.id);
        return next;
      });
      showFlash('Impossible de marquer cette notification comme lue.');
    }
    syncOthers();
  }, [showFlash, syncOthers]);

  const removeOne = useCallback(async (n: NotificationItem) => {
    setRemovedIds((prev) => new Set(prev).add(n.id));
    if (reading?.id === n.id) closeReading();
    try {
      await notificationsApi.remove(n.id);
      showFlash('Notification supprimée.');
    } catch {
      setRemovedIds((prev) => {
        const next = new Set(prev);
        next.delete(n.id);
        return next;
      });
      showFlash('Suppression impossible.');
    }
    syncOthers();
  }, [closeReading, reading, showFlash, syncOthers]);

  const markAllRead = useCallback(async () => {
    const targets = visibleItems.filter(isUnread);
    setReadIds((prev) => {
      const next = new Set(prev);
      targets.forEach((n) => next.add(n.id));
      return next;
    });
    try {
      await notificationsApi.markAllRead();
      showFlash('Toutes les notifications sont marquées comme lues.');
    } catch {
      showFlash('Action impossible pour le moment.');
    }
    syncOthers();
  }, [visibleItems, isUnread, showFlash, syncOthers]);

  const removeAll = useCallback(async () => {
    const targets = [...visibleItems];
    setRemovedIds((prev) => {
      const next = new Set(prev);
      targets.forEach((n) => next.add(n.id));
      return next;
    });
    closeReading();
    try {
      for (const n of targets) await notificationsApi.remove(n.id).catch(() => undefined);
      showFlash('Notifications supprimées.');
    } catch {
      showFlash('Suppression impossible.');
    }
    syncOthers();
  }, [visibleItems, closeReading, showFlash, syncOthers]);

  const sendReply = useCallback(async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reading || !reply.trim()) return;
    setSending(true);
    setReplyError('');
    setNotice('');
    try {
      const res = await notificationsApi.reply(reading.id, reply.trim());
      setReplyConv(res.conversationPublicId ?? reading.conversationPublicId ?? null);
      setNotice('Votre réponse a été envoyée à tous les participants.');
      setReply('');
      setReadIds((prev) => new Set(prev).add(reading.id));
      syncOthers();
    } catch (err: unknown) {
      setReplyError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setSending(false);
    }
  }, [reading, reply, syncOthers]);

  useEffect(() => {
    if (!open) closeReading();
  }, [open, closeReading]);

  useEffect(() => {
    // Fermeture au clic en dehors (tiroir uniquement).
    if (!open || inline) return;
    const handler = (event: MouseEvent) => {
      const hole = (document.querySelector('.ab-notif-drawer') as HTMLElement | null)?.contains(event.target as Node);
      if (!hole) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, inline, onClose]);

  const target = replyConv ?? reading?.conversationPublicId ?? null;

  return (
    <>
      {!inline && open ? <div className="ab-notif-backdrop" aria-hidden="true" /> : null}
      <aside
        className={`ab-notif-drawer${inline ? ' ab-notif-drawer--inline' : ''}`}
        aria-label={readonlyTitle}
        aria-hidden={!open}
        hidden={!open}
      >
        <div className="ab-notif-drawer__head">
          <h2 className="ab-notif-drawer__title">
            <span className="ab-notif-drawer__title-icon" aria-hidden="true"><Bell size={15} /></span>
            {readonlyTitle}
            {unread > 0 ? <span className="ab-notif-badge">{unread > 99 ? '99+' : unread}</span> : null}
          </h2>
          <div className="ab-notif-drawer__actions">
            {visibleItems.length > 0 ? (
              <>
                <button
                  type="button"
                  className="ab-notif-action ab-notif-action--mark"
                  onClick={() => void markAllRead()}
                  disabled={unread === 0}
                  title="Tout marquer comme lu"
                >
                  <Check size={13} /> <span>Tout lire</span>
                </button>
                <button
                  type="button"
                  className="ab-notif-action ab-notif-action--danger"
                  onClick={() => void removeAll()}
                  title="Tout supprimer"
                >
                  <Trash2 size={13} /> <span>Tout supprimer</span>
                </button>
              </>
            ) : null}
            {!inline ? (
              <button
                type="button"
                className="ab-notif-action ab-notif-action--close"
                onClick={onClose}
                aria-label="Fermer"
                title="Fermer"
              >
                <X size={16} />
              </button>
            ) : null}
          </div>
        </div>

        {flash ? <div className="ab-notif-flash" role="status">{flash}</div> : null}

        <div className="ab-notif-drawer__body">
          {visibleItems.length === 0 ? (
            <div className="ab-notif-empty">
              <span className="ab-notif-empty__icon" aria-hidden="true"><Bell size={20} /></span>
              <strong>Aucune notification</strong>
              <span>Vos alertes et messages apparaîtront ici.</span>
            </div>
          ) : (
            visibleItems.map((n) => {
              const unreadOne = isUnread(n);
              return (
                <article
                  key={n.id}
                  className={`ab-notif-item${unreadOne ? ' ab-notif-item--unread' : ''}`}
                  onClick={() => { if (unreadOne) void markRead(n); }}
                  title={unreadOne ? 'Cliquer pour marquer comme lue' : undefined}
                >
                  <span className="ab-notif-icon" aria-hidden="true">
                    <Bell size={15} />
                  </span>
                  <div className="ab-notif-text">
                    <div className="ab-notif-title">{n.title}</div>
                    <div className="ab-notif-body">{n.body}</div>
                    <div className="ab-notif-meta">
                      <span className="ab-notif-sender">{senderLabel(n)}</span>
                      <span className="ab-notif-sep" aria-hidden="true">·</span>
                      <span className="ab-notif-time">{formatWhen(n.createdAt)}</span>
                      <span className={`ab-notif-status${unreadOne ? ' ab-notif-status--unread' : ''}`}>
                        {unreadOne ? 'Non lue' : 'Lue'}
                      </span>
                    </div>
                  </div>
                  <div className="ab-notif-actions">
                    <button
                      type="button"
                      className="ab-notif-action ab-notif-action--read"
                      onClick={() => void markRead(n)}
                      disabled={!unreadOne}
                      title="Marquer comme lue"
                      aria-label="Marquer comme lue"
                    >
                      <Check size={14} />
                    </button>
                    <button
                      type="button"
                      className="ab-notif-action ab-notif-action--open"
                      onClick={() => { setReading(n); if (unreadOne) void markRead(n); }}
                      title="Consulter intégralement"
                      aria-label="Ouvrir la notification"
                    >
                      <Eye size={14} />
                    </button>
                    {n.conversationPublicId ? (
                      <button
                        type="button"
                        className="ab-notif-action ab-notif-action--message"
                        onClick={() => navigate(conversationPath())}
                        title="Ouvrir la conversation"
                        aria-label="Ouvrir la messagerie concernée"
                      >
                        <MessageSquare size={13} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="ab-notif-action ab-notif-action--delete"
                      onClick={() => void removeOne(n)}
                      title="Supprimer"
                      aria-label="Supprimer la notification"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {reading ? (
          <div className="ab-notif-modal" role="dialog" aria-modal="true" aria-label="Notification">
            <div className="ab-notif-modal__backdrop" onClick={closeReading} aria-hidden="true" />
            <div className="ab-notif-modal__card">
              <div className="ab-notif-modal__head">
                <div className="ab-notif-modal__heading">
                  <h2 className="ab-notif-modal__title">{reading.title}</h2>
                  <p className="ab-notif-modal__meta">
                    <span>{senderLabel(reading)}</span>
                    <span className="ab-notif-sep" aria-hidden="true">·</span>
                    <span>{formatFull(reading.createdAt)}</span>
                  </p>
                </div>
                <button
                  type="button"
                  className="ab-notif-action ab-notif-action--close"
                  onClick={closeReading}
                  aria-label="Fermer"
                  title="Fermer"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="ab-notif-modal__body">
                <p className="ab-notif-modal__text">{reading.body}</p>
                {target ? (
                  <button
                    type="button"
                    className="ab-notif-link"
                    onClick={() => navigate(conversationPath())}
                  >
                    <MessageSquare size={14} /> Ouvrir la conversation
                  </button>
                ) : null}
              </div>
              <div className="ab-notif-modal__footer">
                <form onSubmit={sendReply} className="ab-notif-reply">
                  <label htmlFor="ab-notif-reply" className="ab-notif-reply-label">
                    Répondre — le message rejoint la messagerie
                  </label>
                  <textarea
                    id="ab-notif-reply"
                    className="ab-notif-input"
                    rows={3}
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Écrire votre réponse…"
                  />
                  {replyError ? (
                    <p className="ab-notif-modal__error">{replyError}</p>
                  ) : null}
                  <div className="ab-notif-reply__foot">
                    {notice ? <p className="ab-notif-modal__notice">{notice}</p> : <span />}
                    <button
                      type="submit"
                      className="ab-notif-btn"
                      disabled={sending || !reply.trim()}
                    >
                      {sending ? (
                        <>
                          <span className="ab-notif-btn__spinner" aria-hidden="true" />
                          Envoi…
                        </>
                      ) : (
                        <>
                          <Send size={14} /> Envoyer
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        ) : null}
      </aside>
    </>
  );
}
