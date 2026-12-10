// Espace Responsable des opérations — coquille dédiée (sidebar, topbar, notifications).
// Réutilise le socle visuel de l'espace client / agent pour rester cohérent.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileSignature,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Settings,
  Sun,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { tokenStore } from '../../api/client';
import { missionsApi, notificationsApi, requestsApi, supportApi, type NotificationItem } from '../../api/endpoints';
import { NotificationList } from '../../components/notifications/NotificationList';
import '../../components/notifications/notification-list.css';
import { useAvatarUrl } from '../../common/hooks/useAvatarUrl';
import { formatDateTime } from '../../common/format';
import { getStoredTheme, storeTheme, type ThemeChoice } from '../../styles/theme';
import { displayName, initialsOf } from '../client-particulier/client-ui';
import '../client-particulier/client-particulier.css';
import '../agent-centre-appel/agent-centre-appel.css';
import './operations-manager.css';

const COLLAPSE_KEY = 'ab_ops_sidebar_collapsed';

interface NavEntry {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  countKey?: 'dossiers' | 'kyc' | 'ordres' | 'missions' | 'incidents' | 'claims';
}

// Ordre imposé pour le responsable des opérations (refonte des interfaces internes).
const NAV: NavEntry[] = [
  { to: '/espace-operations/tableau-de-bord', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/espace-operations/dossiers', label: 'Demandes et dossiers', icon: FileText, countKey: 'dossiers' },
  { to: '/espace-operations/prestataires', label: 'Gestion des prestataires', icon: Users },
  { to: '/espace-operations/assistant-intelligent', label: 'Assistant intelligent', icon: Bot },
  { to: '/espace-operations/ordres', label: 'Validation des ordres de mission', icon: FileSignature, countKey: 'ordres' },
  { to: '/espace-operations/suivi-missions', label: 'Suivi des missions', icon: ClipboardList, countKey: 'missions' },
  { to: '/espace-operations/incidents', label: 'Incidents et assistance', icon: AlertTriangle, countKey: 'incidents' },
  { to: '/espace-operations/reclamations', label: 'Gestion des réclamations', icon: ClipboardList, countKey: 'claims' },
  { to: '/espace-operations/messages', label: 'Messagerie', icon: MessageSquare },
  { to: '/espace-operations/historique-operations', label: 'Historique', icon: History },
  { to: '/espace-operations/profil', label: 'Mon profil', icon: User },
  { to: '/espace-operations/parametres', label: 'Paramètres', icon: Settings },
];

function isUnread(n: NotificationItem): boolean {
  return n.status !== 'delivered' && n.status !== 'read';
}

export function OperationsLayout({ children }: { children?: ReactNode }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifs, setNotifs] = useState<NotificationItem[]>([]);
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => getStoredTheme());
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [counts, setCounts] = useState({ dossiers: 0, kyc: 0, ordres: 0, missions: 0, incidents: 0, claims: 0 });
  const userBoxRef = useRef<HTMLDivElement>(null);
  const avatarUrl = useAvatarUrl(user?.avatarUrl ?? null);
  const [companyLogoUrl, setCompanyLogoUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    import('../../api/endpoints').then(({ settingsApi }) =>
      settingsApi.logoUrl().then((u) => { if (active) setCompanyLogoUrl(u); }).catch(() => { if (active) setCompanyLogoUrl(null); }),
    );
    return () => { active = false; };
  }, []);

  useEffect(() => { setAvatarFailed(false); }, [avatarUrl]);

  const dark =
    themeChoice === 'dark' ||
    (themeChoice === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    const resolved: 'light' | 'dark' = dark ? 'dark' : 'light';
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.cpTheme = resolved;
  }, [dark]);

  useEffect(() => {
    const sync = () => setThemeChoice(getStoredTheme());
    window.addEventListener('cp-theme-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('cp-theme-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
    setNotifOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (userBoxRef.current && !userBoxRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const toggleTheme = () => {
    const next: ThemeChoice = dark ? 'light' : 'dark';
    storeTheme(next);
    setThemeChoice(next);
  };

  const loadNotifs = useCallback(async () => {
    try {
      const res = await notificationsApi.list({ page: 1, pageSize: 30 });
      setNotifs(Array.isArray(res) ? res : res.items ?? []);
    } catch {
      /* panneau silencieux si l'API est indisponible */
    }
  }, []);

  const loadCounts = useCallback(async () => {
    try {
      const [reqRes, misRes, ticketRes, orderRes] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        missionsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null),
        supportApi.tickets({ scope: 'all', pageSize: 100 }).catch(() => null),
        missionsApi.orders().catch(() => null),
      ]);
      const requests = reqRes ? (Array.isArray(reqRes) ? reqRes : reqRes.items ?? []) : [];
      const missions = misRes ? (Array.isArray(misRes) ? misRes : misRes.items ?? []) : [];
      const tickets = ticketRes ? (Array.isArray(ticketRes) ? ticketRes : ticketRes.items ?? []) : [];
      const orders = Array.isArray(orderRes) ? orderRes : [];
      const orderNeedsOps = new Set(
        orders
          .filter((order) =>
            !order.sentAt
            || (order.providerSignedAt && !order.opsVerifiedAt)
            || (order.opsVerifiedAt && (!order.opsSignedAt || !order.financeSubmittedAt)),
          )
          .map((order) => order.publicId),
      );
      const missionNeedsAttention = missions.filter((mission) => {
        if (['on_hold', 'awaiting_client_confirmation'].includes(mission.status)) return true;
        return Boolean(mission.endDate)
          && !['completed', 'closed', 'cancelled', 'refused'].includes(mission.status)
          && new Date(mission.endDate as string).getTime() < Date.now();
      }).length;
      setCounts({
        dossiers: requests.filter((r) => ['submitted', 'in_review', 'assigned'].includes(r.status)).length,
        // La file KYC est réservée aux examinateurs habilités : pas d'appel
        // interdit depuis l'espace opérations.
        kyc: 0,
        ordres: orderNeedsOps.size,
        missions: missionNeedsAttention,
        incidents: tickets.filter((t) => (t.status === 'open' || t.status === 'in_progress') && t.missionPublicId).length,
        claims: tickets.filter((t) => (t.status === 'open' || t.status === 'in_progress') && !t.missionPublicId).length,
      });
    } catch {
      /* silencieux */
    }
  }, []);

  useEffect(() => {
    void loadNotifs();
    void loadCounts();
    const timer = window.setInterval(() => {
      void loadNotifs();
      void loadCounts();
    }, 10000);
    const onFocus = () => { void loadNotifs(); void loadCounts(); };
    const onNotifChanged = () => { void loadNotifs(); void loadCounts(); };
    window.addEventListener('focus', onFocus);
    window.addEventListener('ab-notifications-changed', onNotifChanged);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('ab-notifications-changed', onNotifChanged);
    };
  }, [loadNotifs, loadCounts, location.pathname]);

  const unread = useMemo(() => notifs.filter(isUnread).length, [notifs]);

  const markRead = async (id: number) => {
    try {
      await notificationsApi.markRead(id);
      setNotifs((prev) => prev.map((n) => (n.id === id ? { ...n, status: 'read' } : n)));
    } catch { /* ignore */ }
  };

  const removeNotif = async (id: number) => {
    try {
      await notificationsApi.remove(id);
      setNotifs((prev) => prev.filter((n) => n.id !== id));
    } catch { /* ignore */ }
  };

  const markAllRead = async () => {
    try {
      await notificationsApi.markAllRead();
      setNotifs((prev) => prev.map((n) => ({ ...n, status: 'read' })));
    } catch { /* ignore */ }
  };

  const signOut = () => {
    const token = tokenStore.get();
    tokenStore.set(null);
    if (token) {
      void fetch('/api/v1/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
    }
    window.location.replace('/');
  };

  return (
    <div
      className={`cp-app cp-shell is-ops${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-mobile-open' : ''}`}
      data-cp-theme={dark ? 'dark' : 'light'}
    >
      {mobileOpen ? <div className="cp-side__backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" /> : null}

      <aside className="cp-side" id="cp-sidebar" aria-label="Navigation responsable des opérations">
        <div className="cp-side__head">
          <div className="cp-side__brand">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              {companyLogoUrl ? (
                <img src={companyLogoUrl} alt="Logo de l'entreprise" style={{ width: 28, height: 28, objectFit: 'contain', borderRadius: 6, background: '#fff', padding: 2, flexShrink: 0 }} />
              ) : null}
              <strong>ALL<span>BUSINESS</span></strong>
            </div>
            <small>Opérations</small>
          </div>
          <button
            type="button"
            className="cp-icon-btn cp-collapse"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Développer le menu' : 'Réduire le menu'}
            title={collapsed ? 'Développer le menu' : 'Réduire le menu'}
          >
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
        </div>

        <nav className="cp-nav" aria-label="Menu principal">
          {NAV.map((item) => {
            const Icon = item.icon;
            const count = item.countKey ? counts[item.countKey] : 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `cp-nav__link${isActive ? ' is-active' : ''}`}
                title={collapsed ? item.label : undefined}
              >
                <Icon size={17} aria-hidden="true" />
                <span className="cp-nav__label">{item.label}</span>
                {count > 0 ? <span className="cp-nav__count">{count > 99 ? '99+' : count}</span> : null}
              </NavLink>
            );
          })}
        </nav>
      </aside>

      <div className="cp-main">
        <header className="cp-top" role="banner">
          <div className="cp-top__left">
            <button
              type="button"
              className="cp-top-btn cp-burger"
              onClick={() => setMobileOpen(true)}
              aria-label="Ouvrir le menu complet"
              aria-expanded={mobileOpen}
              aria-controls="cp-sidebar"
              title="Ouvrir le menu"
            >
              <Menu size={18} />
            </button>
            <div className="cp-top__title" />
          </div>

          <div className="cp-top__right">
            <button
              type="button"
              className="cp-top-btn"
              onClick={toggleTheme}
              aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
              title={dark ? 'Mode clair' : 'Mode sombre'}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <button
              type="button"
              className="cp-top-btn"
              onClick={() => { setNotifOpen(true); setMenuOpen(false); }}
              aria-label={`Notifications${unread ? ` (${unread} non lues)` : ''}`}
              title="Notifications"
            >
              <Bell size={18} />
              {unread > 0 ? <span className="cp-top-badge">{unread > 99 ? '99+' : unread}</span> : null}
            </button>

            <div className="cp-user" ref={userBoxRef}>
              <button
                type="button"
                className="cp-avatar"
                onClick={() => { setMenuOpen((v) => !v); setNotifOpen(false); }}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Menu du compte"
                title={displayName(user)}
              >
                {avatarUrl && !avatarFailed ? (
                  <img src={avatarUrl} alt="" onError={() => setAvatarFailed(true)} />
                ) : (
                  initialsOf(user)
                )}
              </button>
              {menuOpen ? (
                <div className="cp-menu" role="menu">
                  <div className="cp-menu__id">
                    <span className="cp-menu__role">Responsable des opérations</span>
                    <strong>{displayName(user)}</strong>
                    <small>{user?.email || user?.phone || 'Responsable des opérations'}</small>
                  </div>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('/espace-operations/profil'); }}>
                    <User size={15} /> Mon profil
                  </button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('/espace-operations/parametres'); }}>
                    <Settings size={15} /> Paramètres
                  </button>
                  <button type="button" role="menuitem" className="cp-menu__danger" onClick={() => void signOut()}>
                    <LogOut size={15} /> Déconnexion
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="cp-content" id="cp-main">
          {children ?? <Outlet />}
        </main>
      </div>

      {notifOpen ? (
        <NotificationList
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          items={notifs}
        />
      ) : null}
    </div>
  );
}
