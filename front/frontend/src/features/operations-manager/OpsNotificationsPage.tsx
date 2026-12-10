// Notifications du responsable des opérations — page pleine, actions réelles.
import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { notificationsApi, type NotificationItem } from '../../api/endpoints';
import { NotificationList } from '../../components/notifications/NotificationList';
import '../../components/notifications/notification-list.css';
import { AgentPageHead, AgentSpinner } from '../agent-centre-appel/agent-ui';

export function OpsNotificationsPage() {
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

  useEffect(() => {
    const onChanged = () => void load(true);
    window.addEventListener('ab-notifications-changed', onChanged);
    return () => window.removeEventListener('ab-notifications-changed', onChanged);
  }, [load]);

  return (
    <>
      <AgentPageHead title="Notifications" />
      {loading ? (
        <AgentSpinner label="Chargement des notifications…" />
      ) : (
        <div className="cp-card ops-notifications-card">
          <div className="cp-card__head">
            <div><h2><Bell size={16} /> Toutes les notifications</h2><p>Actions disponibles sur une même ligne : marquer comme lu, lire et répondre, supprimer.</p></div>
            <span className="cp-hint">{items.length}</span>
          </div>
          <NotificationList open onClose={() => undefined} items={items} inline />
        </div>
      )}
    </>
  );
}
