// Espace Client entreprise — coquille dédiée (sidebar rétractable, barre supérieure,
// notifications). Aucun autre acteur n'utilise ce layout : les interfaces des autres
// profils et la page de présentation restent inchangées.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Sun,
  Trash2,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { tokenStore } from '../../api/client';
import { notificationsApi, missionsApi, requestsApi, supportApi, type NotificationItem } from '../../api/endpoints';
import { NotificationList } from '../../components/notifications/NotificationList';
import '../../components/notifications/notification-list.css';
import { useAvatarUrl } from '../../common/hooks/useAvatarUrl';
import { formatDateTime } from '../../common/format';
import { getStoredTheme, storeTheme, type ThemeChoice } from '../../styles/theme';
import { displayName, initialsOf } from './client-ui';
import './client-entreprise.css';

const COLLAPSE_KEY = 'ab_cp_sidebar_collapsed';

interface NavEntry {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  countKey?: 'requests' | 'missions' | 'messages' | 'claims';
  action?: 'logout';
}

const NAV: NavEntry[] = [
  { to: '/espace-entreprise/tableau-de-bord', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/espace-entreprise/prestataires', label: 'Trouver un prestataire', icon: Search },
  { to: '/espace-entreprise/demandes', label: 'Demandes de service', icon: FileText, countKey: 'requests' },
  { to: '/espace-entreprise/missions', label: 'Mes missions', icon: ClipboardList },
  { to: '/espace-entreprise/paiements', label: 'Paiements et conditions', icon: Wallet },
  { to: '/espace-entreprise/recus', label: 'Mes reçus', icon: FileText },
  { to: '/espace-entreprise/messages', label: 'Messagerie', icon: MessageSquare },
  { to: '/espace-entreprise/reclamations', label: 'Réclamations', icon: AlertTriangle, countKey: 'claims' },
  { to: '/espace-entreprise/historique', label: 'Historique', icon: History },
  { to: '/espace-entreprise/profil', label: 'Profil de l’entreprise', icon: User },
  { to: '/espace-entreprise/kyc', label: 'Identification KYC', icon: ShieldCheck },
  { to: '/espace-entreprise/parametres', label: 'Paramètres', icon: Settings },
];

function isUnread(n: NotificationItem): boolean {
  return n.status !== 'delivered' && n.status !== 'read';
}

export function ClientEntrepriseLayout({ children }: { children?: ReactNode }) {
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
  const [counts, setCounts] = useState({ requests: 0, missions: 0, messages: 0, claims: 0 });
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

  // Synchronisation avec les changements de thème effectués depuis les Paramètres
  // (même onglet) ou depuis un autre onglet.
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
    const [reqRes, misRes, ticketRes, convRes] = await Promise.all([
      requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
      missionsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
      supportApi.tickets({ pageSize: 100 }).catch(() => null),
      supportApi.conversations().catch(() => null),
    ]);
    const requests = reqRes ? (Array.isArray(reqRes) ? reqRes : reqRes.items ?? []) : [];
    const missions = misRes ? (Array.isArray(misRes) ? misRes : misRes.items ?? []) : [];
    const tickets = ticketRes ? (Array.isArray(ticketRes) ? ticketRes : ticketRes.items ?? []) : [];
    const conversations = Array.isArray(convRes) ? convRes : [];
    setCounts({
      requests: requests.filter((r) => ['submitted', 'in_review', 'assigned'].includes(r.status)).length,
      missions: missions.filter((m) => ['order_sent', 'accepted', 'deposit_pending', 'on_hold', 'awaiting_client_confirmation', 'evidence_submitted'].includes(m.status)).length,
      messages: conversations.filter((c) => c.messageCount > 0).length,
      claims: tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
    });
  }, []);

  useEffect(() => {
    void loadNotifs();
    void loadCounts();
    const timer = window.setInterval(() => {
      void loadNotifs();
      void loadCounts();
    }, 20000);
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
  // Nouvelles informations sur les demandes : notifications non lues liées aux dossiers.
  const requestAlerts = useMemo(
    () => notifs.filter((n) => isUnread(n) && (n.link?.includes('/demandes') || n.event?.startsWith('request.'))).length,
    [notifs],
  );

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
      className={`cp-app cp-shell${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-mobile-open' : ''}`}
      data-cp-theme={dark ? 'dark' : 'light'}
    >
      {mobileOpen ? <div className="cp-side__backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" /> : null}

      <aside className="cp-side" id="cp-sidebar" aria-label="Navigation espace client entreprise">
        <div className="cp-side__head">
          <div className="cp-side__brand">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              {companyLogoUrl ? (
                <img src={companyLogoUrl} alt="Logo de l'entreprise" style={{ width: 28, height: 28, objectFit: 'contain', borderRadius: 6, background: '#fff', padding: 2, flexShrink: 0 }} />
              ) : null}
              <strong>ALL<span>BUSINESS</span></strong>
            </div>
            <small>Plateforme économique</small>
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
            const count = item.countKey === 'requests'
              ? requestAlerts
              : item.countKey
                ? counts[item.countKey]
                : 0;
            if (item.action === 'logout') {
              return (
                <button
                  key={item.to}
                  type="button"
                  className="cp-nav__link cp-nav__link--danger"
                  onClick={signOut}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span className="cp-nav__label">{item.label}</span>
                </button>
              );
            }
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
            {/* Bouton d'ouverture du menu complet — visible uniquement sur mobile. */}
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
                    <strong>{displayName(user)}</strong>
                    <small>{user?.email || user?.phone || 'Client entreprise'}</small>
                  </div>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('/espace-entreprise/profil'); }}>
                    <User size={15} /> Mon profil
                  </button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('/espace-entreprise/parametres'); }}>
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

        <main className="cp-content" id="cp-main">{children ?? <Outlet />}</main>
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
