// Notifications — réception réelle des messages et alertes de la plateforme.
import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { notificationsApi, type NotificationItem } from '../../api/endpoints';
import { NotificationList } from '../../components/notifications/NotificationList';
import '../../components/notifications/notification-list.css';

export function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await notificationsApi.list({ page: 1, pageSize: 100 });
      setItems(Array.isArray(res) ? res : res.items ?? []);
    } catch {
      if (!silent) setItems([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Les actions du panneau (lire, supprimer, répondre) émettent cet événement :
  // la page se resynchronise pour que les boutons aient un effet visible.
  useEffect(() => {
    const onChanged = () => void load(true);
    window.addEventListener('ab-notifications-changed', onChanged);
    return () => window.removeEventListener('ab-notifications-changed', onChanged);
  }, [load]);

  const markAll = async () => {
    await notificationsApi.markAllRead().catch(() => undefined);
    setItems((prev) => prev.map((n) => ({ ...n, status: 'delivered' })));
  };

  const unread = items.filter((n) => n.status !== 'delivered' && n.status !== 'read').length;

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Notifications</h1>
          <p className="page-header__subtitle">
            Messages reçus des clients, vendeurs et agents en charge de vos dossiers.
          </p>
        </div>
        <div className="page-header__actions">
          <button type="button" className="btn btn--secondary" onClick={() => void markAll()} disabled={unread === 0}>
            <CheckCheck size={15} /> Tout marquer comme lu
          </button>
        </div>
      </header>

      {loading ? (
        <div className="card">
          <div className="spinner"><span aria-hidden="true" /> Chargement…</div>
        </div>
      ) : null}

      {!loading && items.length === 0 ? (
        <div className="card">
          <div className="empty-state"><Bell size={26} style={{ marginBottom: 8 }} /><br />Aucune notification pour le moment.</div>
        </div>
      ) : null}

      {!loading && items.length > 0 ? (
        <NotificationList
          open
          inline
          onClose={() => undefined}
          items={items}
          readonlyTitle="Notifications"
        />
      ) : null}
    </>
  );
}
