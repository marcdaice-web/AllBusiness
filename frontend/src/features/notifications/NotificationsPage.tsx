// Notifications — réception réelle des messages et alertes de la plateforme.
import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { notificationsApi, type NotificationItem } from '../../api/endpoints';
import { formatDateTime } from '../../common/format';

export function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await notificationsApi.list({ page: 1, pageSize: 100 });
      setItems(Array.isArray(res) ? res : res.items ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const markAll = async () => {
    await notificationsApi.markAllRead().catch(() => undefined);
    setItems((prev) => prev.map((n) => ({ ...n, status: 'delivered' })));
  };

  const markOne = async (id: number) => {
    await notificationsApi.markRead(id).catch(() => undefined);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, status: 'delivered' } : n)));
  };

  const removeOne = async (id: number) => {
    await notificationsApi.remove(id).catch(() => undefined);
    setItems((prev) => prev.filter((n) => n.id !== id));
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

      <div className="card">
        {loading ? <div className="spinner"><span aria-hidden="true" /> Chargement…</div> : null}
        {!loading && items.length === 0 ? (
          <div className="empty-state"><Bell size={26} style={{ marginBottom: 8 }} /><br />Aucune notification pour le moment.</div>
        ) : null}
        {!loading && items.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {items.map((n) => {
              const isUnread = n.status !== 'delivered' && n.status !== 'read';
              return (
                <div
                  key={n.id}
                  style={{
                    display: 'flex', gap: 11, alignItems: 'flex-start', padding: '11px 13px',
                    borderRadius: 12, border: '1px solid var(--cl-line)',
                    background: isUnread ? 'var(--cl-primary-soft)' : 'var(--cl-surface)',
                  }}
                >
                  <span style={{ color: 'var(--cl-primary)', display: 'grid', placeItems: 'center', marginTop: 2 }}><Bell size={16} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.2, fontWeight: 700 }}>{n.title}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--cl-ink-soft)', marginTop: 2, whiteSpace: 'pre-wrap' }}>{n.body}</div>
                    <div style={{ fontSize: 11, color: 'var(--cl-muted)', marginTop: 4 }}>
                      {formatDateTime(n.createdAt)} · {isUnread ? 'Non lue' : 'Lue'}
                    </div>
                  </div>
                  {isUnread ? (
                    <button type="button" className="btn btn--ghost btn--sm" title="Marquer comme lue" onClick={() => void markOne(n.id)}>
                      <CheckCheck size={14} />
                    </button>
                  ) : null}
                  <button type="button" className="btn btn--ghost btn--sm" title="Supprimer" onClick={() => void removeOne(n.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </>
  );
}
