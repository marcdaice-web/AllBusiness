import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  FileText,
  FolderOpen,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { tokenStore } from '../../api/client';
import { kycApi, notificationsApi, requestsApi, type NotificationItem } from '../../api/endpoints';
import { NotificationList } from '../../components/notifications/NotificationList';
import '../../components/notifications/notification-list.css';
import { useAvatarUrl } from '../../common/hooks/useAvatarUrl';
import { formatDateTime } from '../../common/format';
import { getStoredTheme, storeTheme, type ThemeChoice } from '../../styles/theme';
import { seenKycIds, seenRequestIds } from './dossier-seen';
import { displayName, initialsOf } from '../client-particulier/client-ui';
import '../client-particulier/client-particulier.css';
import './agent-centre-appel.css';

const COLLAPSE_KEY = 'ab_aca_sidebar_collapsed';

interface NavEntry {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  countKey?: 'requests' | 'qualification' | 'kyc';
}

// Ordre imposé pour l'agent du centre d'appel (refonte des trois interfaces internes).
const NAV: NavEntry[] = [
  { to: '/espace-agent/tableau-de-bord', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/espace-agent/clients', label: 'Clients', icon: Users },
  { to: '/espace-agent/demandes', label: 'Demandes reçues', icon: FileText, countKey: 'requests' },
  { to: '/espace-agent/qualification', label: 'Prise en charge', icon: FileSearch, countKey: 'qualification' },
  { to: '/espace-agent/dossiers-clients', label: 'Dossiers clients', icon: FolderOpen },
  { to: '/espace-agent/kyc', label: 'Vérification KYC', icon: ShieldCheck, countKey: 'kyc' },
  { to: '/espace-agent/messages', label: 'Messagerie des dossiers', icon: MessageSquare },

  { to: '/espace-agent/assistance-ia', label: 'Assistance intelligente par IA', icon: Bot },
  { to: '/espace-agent/historique-operations', label: 'Historique des opérations', icon: History },
  { to: '/espace-agent/profil', label: 'Profil', icon: User },
  { to: '/espace-agent/parametres', label: 'Paramètres', icon: Settings },
];

function isUnread(n: NotificationItem): boolean {
  return n.status !== 'delivered' && n.status !== 'read';
}

export function AgentCentreAppelLayout({ children }: { children?: ReactNode }) {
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
  const [counts, setCounts] = useState({ requests: 0, qualification: 0, kyc: 0 });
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
      const [res, kycRes] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }),
        kycApi.queue({ page: 1, pageSize: 100 }).catch(() => null),
      ]);
      const list = Array.isArray(res) ? res : res.items ?? [];
      const kycList = kycRes ? (Array.isArray(kycRes) ? kycRes : kycRes.items ?? []) : [];
      // Seuls les dossiers encore à consulter ou à traiter sont comptés :
      // une demande déjà prise en charge (en examen, affectée) ou un dossier
      // KYC en cours d'instruction ne doit plus alimenter le badge.
      const seenRequests = new Set(seenRequestIds());
      const seenKyc = new Set(seenKycIds());
      setCounts({
        requests: list.filter((r: any) => r.status === 'submitted' && !seenRequests.has(r.publicId)).length,
        // Badge « Pris en charge » : uniquement les dossiers qui n'ont PAS
        // encore été pris en charge. Dès qu'un dossier est en examen,
        // affecté ou traité, il quitte le compteur.
        qualification: list.filter((r: any) => r.status === 'submitted').length,
        // Un dossier pris en charge (assigné à un agent) ou déjà consulté ne compte plus.
        kyc: kycList.filter((c) => c.status === 'pending' && !c.assigned_to && !seenKyc.has(c.publicId)).length,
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
    }, 20000);
    const onFocus = () => { void loadNotifs(); void loadCounts(); };
    // Un dossier vient d'être consulté : le badge correspondant disparaît sans attendre.
    // After a modal closes the page navigates back; wait briefly then reload counts
    // so the badge counts reflect the current count of unseen KYC/requests.
    // The badge disappears once the opened item is no longer in the filtered pending list.
    // When loadCounts is already pending queue it once more for the same update.
    const onSeen = () => { void loadCounts(); };
    const onNotifChanged = () => { void loadNotifs(); void loadCounts(); };
    let _seenSlotGuard = 0;
    // Older: void onSeen(); below is commented out to avoid early silent rerun.
    
    window.addEventListener('focus', onFocus);
    window.addEventListener('ab-dossiers-seen', onSeen);
    window.addEventListener('ab-notifications-changed', onNotifChanged);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('ab-dossiers-seen', onSeen);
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
      className={`cp-app cp-shell${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-mobile-open' : ''}`}
      data-cp-theme={dark ? 'dark' : 'light'}
    >
      {mobileOpen ? <div className="cp-side__backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" /> : null}

      <aside className="cp-side" id="cp-sidebar" aria-label="Navigation agent du centre d'appel">
        <div className="cp-side__head">
          <div className="cp-side__brand">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              {companyLogoUrl ? (
                <img src={companyLogoUrl} alt="Logo de l'entreprise" style={{ width: 28, height: 28, objectFit: 'contain', borderRadius: 6, background: '#fff', padding: 2, flexShrink: 0 }} />
              ) : null}
              <strong>ALL<span>BUSINESS</span></strong>
            </div>
            <small>Centre d'appels</small>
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
                    <span className="cp-menu__role">Centre d’appels</span>
                    <strong>{displayName(user)}</strong>
                    <small>{user?.email || user?.phone || 'Agent centre d\'appel'}</small>
                  </div>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('/espace-agent/profil'); }}>
                    <User size={15} /> Mon profil
                  </button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('/espace-agent/parametres'); }}>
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
