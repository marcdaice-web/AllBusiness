// Layout client — refonte complète (barre latérale, barre supérieure, navigation, notifications).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { navForRoles } from '../../app/navigation';
import { notificationsApi, type NotificationItem } from '../../api/endpoints';
import { NotificationList } from '../notifications/NotificationList';
import '../notifications/notification-list.css';
import { useAvatarUrl } from '../../common/hooks/useAvatarUrl';
import { formatDateTime } from '../../common/format';
import { getStoredTheme, storeTheme, type ThemeChoice } from '../../styles/theme';
import {
  AlertTriangle, Bell, ClipboardList, CreditCard, FileText, History, LayoutDashboard, LogOut,
  Megaphone, MessageSquare, Package, Receipt, Search, Settings, ShieldCheck, ShoppingBag,
  ShoppingCart, Store, Truck, User, Users, Wallet, X,
} from 'lucide-react';
import './client-layout.css';
import './espace-skin.css';

const COLLAPSE_KEY = 'ab_client_sidebar_collapsed';

function initials(firstName?: string | null, lastName?: string | null): string {
  const a = (firstName ?? '').trim().charAt(0);
  const b = (lastName ?? '').trim().charAt(0);
  return (a + b).toUpperCase() || '';
}

/** Icône professionnelle (azur sur la barre bleue) pour chaque entrée du menu. */
function iconFor(label: string, to: string) {
  const l = label.toLowerCase();
  if (to.includes('tableau-de-bord') || l.includes('tableau de bord')) return <LayoutDashboard />;
  if (l.includes('prestataire')) return <Search />;
  if (l.includes('produit')) return l.includes('publication') ? <Package /> : <ShoppingBag />;
  if (l.includes('offre') || l.includes('promotion') || l.includes('publicit')) return <Megaphone />;
  if (l.includes('commande')) return l.includes('historique') ? <History /> : <ShoppingCart />;
  if (l.includes('vente')) return <Truck />;
  if (l.includes('demande')) return <FileText />;
  if (l.includes('mission') || l.includes('ordre')) return <ClipboardList />;
  if (l.includes('identification') || l.includes('kyc')) return <ShieldCheck />;
  if (l.includes('reversement')) return <CreditCard />;
  if (l.includes('paiement') || l.includes('finance') || l.includes('revenu') || l.includes('solde')) return <Wallet />;
  if (l.includes('reçu') || l.includes('document')) return <Receipt />;
  if (l.includes('message')) return <MessageSquare />;
  if (l.includes('réclam') || l.includes('assistance') || l.includes('notification')) return <AlertTriangle />;
  if (l.includes('historique')) return <History />;
  if (l.includes('compte') || l.includes('utilisateur')) return <Users />;
  if (l.includes('secteur') || l.includes('sous-secteur')) return <Package />;
  if (l.includes('profil') || l.includes('entreprise')) return <User />;
  if (l.includes('paramètre') || l.includes('réglage')) return <Settings />;
  if (l.includes('boutique') || l.includes('vendeur')) return <Store />;
  return <Bell />;
}

export function ClientLayout({ children }: { children?: ReactNode }) {
  const { user, roles, permissions, logout } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifs, setNotifs] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnread] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => getStoredTheme());
  const location = useLocation();
  const navigate = useNavigate();
  const accountBoxRef = useRef<HTMLDivElement>(null);

  const resolvedDark =
    themeChoice === 'dark' ||
    (themeChoice === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => {
    const next: ThemeChoice = resolvedDark ? 'light' : 'dark';
    storeTheme(next);
    setThemeChoice(next);
    document.documentElement.dataset.theme = next;
  };

  useEffect(() => {
    const theme = themeChoice === 'system' ? (resolvedDark ? 'dark' : 'light') : themeChoice;
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.cpTheme = theme;
  }, [themeChoice, resolvedDark]);

  // Synchronisation avec le choix effectué dans les paramètres du compte.
  useEffect(() => {
    const sync = () => setThemeChoice(getStoredTheme());
    window.addEventListener('cp-theme-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('cp-theme-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const navGroups = useMemo(() => navForRoles(roles, permissions), [roles, permissions]);
  const storedAvatarUrl = useAvatarUrl(user?.avatarUrl ?? null);
  const avatarUrl = storedAvatarUrl ?? user?.profilePhoto ?? null;
  const [companyLogoUrl, setCompanyLogoUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    import('../../api/endpoints').then(({ settingsApi }) =>
      settingsApi.logoUrl().then((u) => { if (active) setCompanyLogoUrl(u); }).catch(() => { if (active) setCompanyLogoUrl(null); }),
    );
    return () => { active = false; };
  }, []);
  // Badge « Demandes » : nouvelles informations non lues sur les dossiers.
  const requestAlerts = useMemo(
    () =>
      notifs.filter(
        (n) =>
          n.status !== 'delivered' &&
          n.status !== 'read' &&
          (n.link?.includes('/demandes') || n.event?.startsWith('request.')),
      ).length,
    [notifs],
  );

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  // Menu mobile : verrouille le fond, ferme avec Échap et rend le focus au burger.
  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileOpen]);

  const refreshNotifs = useCallback(async () => {
    try {
      const res = await notificationsApi.list({ page: 1, pageSize: 20 });
      const list = Array.isArray(res) ? res : res.items;
      setNotifs(list);
      setUnread(list.filter((n: NotificationItem) => n.status !== 'delivered' && n.status !== 'read').length);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshNotifs();
    const interval = window.setInterval(() => void refreshNotifs(), 15000);
    const onFocus = () => void refreshNotifs();
    const onNotifChanged = () => void refreshNotifs();
    window.addEventListener('focus', onFocus);
    window.addEventListener('ab-notifications-changed', onNotifChanged);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('ab-notifications-changed', onNotifChanged);
    };
  }, [refreshNotifs]);

  const markNotifRead = async (id: number) => {
    try {
      await notificationsApi.markRead(id);
      setNotifs((prev) => prev.map((n) => (n.id === id ? { ...n, status: 'read' as const } : n)));
      setUnread((prev) => Math.max(0, prev - (notifs.find((n) => n.id === id)?.status !== 'delivered' && notifs.find((n) => n.id === id)?.status !== 'read' ? 1 : 0)));
    } catch { /* ignore */ }
  };

  const removeNotif = async (id: number) => {
    try {
      await notificationsApi.remove(id);
      setNotifs((prev) => prev.filter((n) => n.id !== id));
      setUnread((prev) => Math.max(0, prev - (notifs.find((n) => n.id === id)?.status !== 'delivered' && notifs.find((n) => n.id === id)?.status !== 'read' ? 1 : 0)));
    } catch { /* ignore */ }
  };

  const markAllRead = async () => {
    try {
      await notificationsApi.markAllRead();
      setNotifs((prev) => prev.map((n) => ({ ...n, status: 'read' as const })));
      setUnread(0);
    } catch { /* ignore */ }
  };

  const closeNotifPanel = () => setNotifOpen(false);

  const toggleNotifs = () => {
    setNotifOpen((o) => !o);
    if (!notifOpen) void refreshNotifs();
  };

  const removeAllNotifs = async () => {
    try {
      for (const n of notifs) {
        await notificationsApi.remove(n.id).catch(() => undefined);
      }
      setNotifs([]);
      setUnread(0);
    } catch {
      // ignore
    }
  };

  const renderAvatar = () =>
    avatarUrl ? (
      <img src={avatarUrl} alt="" aria-hidden="true" className="side-avatar-img" />
    ) : (
      <span className="side-avatar-fallback">{initials(user?.firstName, user?.lastName)}</span>
    );

  return (
    <div className={`client-app ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}${roles.includes('admin') ? ' is-admin' : ''}${roles.includes('vendeur') || user?.accountType === 'vendeur' ? ' is-vendeur' : ''}`}>
      <div className="client-side-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />

      {/* ---------- Barre latérale ---------- */}
      <aside className="client-side" id="app-sidebar" aria-label="Navigation principale">
        <div className="side-brand">
          {companyLogoUrl ? (
            <img src={companyLogoUrl} alt="Logo de l'entreprise" className="side-brand__logo" />
          ) : null}
          <div className="side-brand__text">
            ALL<span>BUSINESS</span>
          </div>
          <button
            className="side-icon-btn side-collapse"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Réduire ou agrandir la barre latérale"
            title={collapsed ? 'Agrandir' : 'Réduire'}
          >
            {collapsed ? '›' : '‹'}
          </button>
          <button
            className="side-icon-btn side-mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Fermer le menu"
            title="Fermer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="side-nav" aria-label="Menu">
          {navGroups.map((group, gi) => (
            <div key={gi} className="side-nav__group">
              {group.label && !collapsed && <div className="side-nav__group-label">{group.label}</div>}
              {group.items.map((item: any) => {
                const isRequests = item.to === '/demandes' || item.to === '/espace-client/demandes';
                const count = isRequests ? requestAlerts : item.count;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={Boolean(item.end)}
                    className={({ isActive }) => 'side-nav__link' + (isActive ? ' is-active' : '')}
                    title={item.label}
                  >
                    <i aria-hidden="true">{iconFor(item.label, item.to)}</i>
                    <span className="side-nav__label">{item.label}</span>
                    {(item.badge || (count && count > 0)) && (
                      <span className="side-nav__badge">{item.badge || count}</span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}

        </nav>
      </aside>

      {/* ---------- Zone principale ---------- */}
      <div className="client-main">
        {/* Barre supérieure : burger (mobile) + thème + notifications + avatar */}
        <header className="top-bar" role="banner">
          <div className="top-bar__left">
            <button
              className="side-icon-btn top-burger"
              onClick={() => setMobileOpen(true)}
              aria-label="Ouvrir le menu"
              aria-controls="app-sidebar"
              aria-expanded={mobileOpen}
              title="Menu"
            >
              ☰
            </button>
          </div>
          <div className="top-bar__right">
            <button
              className="top-icon-btn"
              onClick={toggleTheme}
              title={resolvedDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
              aria-label="Changer de thème"
            >
              {resolvedDark ? '☀' : '☾'}
            </button>
            <button
              className="top-icon-btn"
              onClick={toggleNotifs}
              aria-label="Notifications"
              aria-expanded={notifOpen}
              title="Notifications"
            >
              <span aria-hidden="true">🔔</span>
              {unreadCount > 0 && <span className="top-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
            </button>
            <div className="top-user" ref={accountBoxRef}>
              <button
                className="top-avatar"
                onClick={() => { setMenuOpen((o) => !o); setNotifOpen(false); }}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                title="Mon compte"
              >
                {renderAvatar()}
              </button>
              {menuOpen && (
                <div className="top-menu" role="menu">
                  <div className="top-menu__id">
                    <strong>{[user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Mon compte'}</strong>
                    <small>{user?.email || user?.phone || ''}</small>
                  </div>
                  <button role="menuitem" onClick={() => { setMenuOpen(false); navigate('/profil'); }}>
                    <User size={15} /> Profil
                  </button>
                  <button role="menuitem" onClick={() => { setMenuOpen(false); navigate('/parametres-compte'); }}>
                    <Settings size={15} /> Paramètres
                  </button>
                  <button role="menuitem" className="top-menu__logout" onClick={() => { setMenuOpen(false); void logout(); }}>
                    <LogOut size={15} /> Déconnexion
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Panneau de notifications */}
        {notifOpen && (
          <>
            <NotificationList
              open={notifOpen}
              onClose={() => { setNotifOpen(false); }}
              items={notifs}
              readonlyTitle="Notifications"
            />
          </>
        )}

        <main className="client-content" id="main-content">{children ?? <Outlet />}</main>
      </div>
    </div>
  );
}
