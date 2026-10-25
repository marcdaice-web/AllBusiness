// Layout du back-office : barre latérale filtrée par permissions + notifications.
import { useMemo, useState, type ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { notificationsApi, type NotificationItem } from '../../api/endpoints';
import { formatDateTime } from '../../common/format';
import './layout.css';

interface NavItem {
  to: string;
  label: string;
  permissions?: string[];
  match?: (segments: string[]) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Tableau de bord' },
  { to: '/demandes', label: 'Demandes', permissions: ['request.create', 'request.view_own', 'request.view_all'] },
  { to: '/missions', label: 'Missions', permissions: ['mission.view_own', 'mission.view_all', 'mission.create_order'] },
  { to: '/paiements', label: 'Paiements', permissions: ['payment.register', 'payment.view_all', 'payment.view_own'] },
  { to: '/reversements', label: 'Reversements', permissions: ['payout.prepare', 'payout.validate', 'payout.view_all'] },
  { to: '/kyc', label: 'KYC', permissions: ['kyc.submit', 'kyc.view_queue', 'kyc.view_own'] },
  { to: '/recus', label: 'Reçus', permissions: ['receipt.view_own', 'receipt.view_all'] },
  { to: '/finance', label: 'Finance & trésorerie', permissions: ['finance.balances', 'finance.journal'] },
  { to: '/support', label: 'Réclamations & messaging', permissions: ['ticket.create', 'ticket.handle', 'message.participate'] },
  { to: '/utilisateur', label: 'Comptes internes', permissions: ['users.manage'] },
  { to: '/parametres', label: 'Paramètres', permissions: ['settings.manage'] },
];

export function DashboardLayout({ children }: { children?: ReactNode }) {
  const { user, roles, permissions, logout } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnread] = useState(0);

  const items = useMemo(
    () => NAV_ITEMS.filter((item) => !item.permissions || item.permissions.some((p) => permissions.includes(p))),
    [permissions],
  );

  const toggleNotifs = async () => {
    const open = !notifOpen;
    setNotifOpen(open);
    if (!open) return;
    try {
      const res = await notificationsApi.list({ pageSize: 20 });
      const list = Array.isArray(res) ? res : res.items;
      setNotifs(list.map((n) => ({ ...n, status: n.status })));
      // Les notifications préparées ou envoyées peuvent être accusées réception (§14).
      setUnread(list.filter((n) => n.status !== 'delivered').length);
    } catch {
      setNotifs([]);
    }
  };

  const ack = async (id: number) => {
    try {
      await notificationsApi.ack(id);
      setNotifs((prev) => prev.map((n) => (n.id === id ? { ...n, status: 'delivered' } : n)));
      setUnread(0);
    } catch {
      /* les erreurs restent visibles côté serveur */
    }
  };

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar__brand">
          <strong>ALL BUSINESS</strong>
          <span>Plateforme économique</span>
        </div>
        <nav className="sidebar__nav" aria-label="Navigation principale">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => (isActive ? 'active' : '')}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <footer className="sidebar__footer">{roles.join(', ')}</footer>
      </aside>

      <div className="layout__main">
        <header className="topbar">
          <span className="topbar__title">Back-office</span>
          <div className="topbar__right">
            <button type="button" className="topbar__bell" onClick={toggleNotifs} aria-label="Notifications">
              🔔{unreadCount > 0 ? <span className="topbar__count">{unreadCount}</span> : null}
            </button>
            <span className="topbar__user">
              {user ? `${user.firstName} ${user.lastName}` : '—'}
            </span>
            <button type="button" className="btn btn--ghost" onClick={() => void logout()}>
              Déconnexion
            </button>
          </div>
        </header>

        {notifOpen ? (
          <div className="notifs">
            <h3>Notifications</h3>
            {notifs.length === 0 ? <p>Aucune notification.</p> : (
              <ul>
                {notifs.map((n) => (
                  <li key={n.id}>
                    <div>
                      <strong>{n.title}</strong>
                      <p>{n.body}</p>
                      <small>{formatDateTime(n.createdAt)}</small>
                    </div>
                    {n.status !== 'delivered' ? (
                      <button type="button" className="btn btn--secondary" onClick={() => void ack(n.id)}>
                        Accuser réception
                      </button>
                    ) : <small>Reçu ✓</small>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        <main className="content">{children ?? <Outlet />}</main>
      </div>
    </div>
  );
}
