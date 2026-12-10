import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  AreaChart, Area, BarChart, Bar, XAxis, Tooltip, PieChart, Pie, Cell, ResponsiveContainer,
} from 'recharts';
import {
  LayoutDashboard, PlusCircle, ListChecks, MapPin, Wallet, MessageSquare, Flag, History,
  User, Settings, Bell, Sun, Moon, ChevronLeft, ChevronRight, Check, Download, Paperclip,
  ArrowRight, LogOut, ShieldCheck, AlertCircle, Send, Clock, Phone, Mail, Sparkles,
} from 'lucide-react';

/* ============================================================
   THÈMES ET TOKENS
   La barre latérale garde toujours la même couleur (SIDE).
============================================================ */
const LIGHT = {
  bg: '#f4f6fb', surface: '#ffffff', surface2: '#f7f8fc', line: '#e6e9f1',
  text: '#0d1424', muted: '#5b6578', faint: '#8b93a5', ink: '#2563eb', inkText: '#ffffff',
  accent: '#2563eb', accentSoft: 'rgba(37,99,235,.10)', hover: '#f1f4fa',
};
const DARK = {
  bg: '#070b14', surface: '#0d1422', surface2: '#0a1120', line: '#18223a',
  text: '#edf1f9', muted: '#9aaad0', faint: '#60709a', ink: '#6ea0ff', inkText: '#0a1224',
  accent: '#6ea0ff', accentSoft: 'rgba(110,160,255,.12)', hover: '#121b2e',
};
const SIDE = {
  bg: '#1e3a8a', hover: '#2448a0', active: '#2563eb', line: '#2c4fa8',
  text: '#c7d8ff', hi: '#ffffff', accent: '#bfdbfe', chip: '#3b64c4',
};

const STATUS_META = {
  run: { label: 'En cours', bg: 'rgba(37,99,235,.12)', fg: '#3b82f6' },
  done: { label: 'Terminée', bg: 'rgba(5,150,105,.12)', fg: '#10b981' },
  wait: { label: 'En attente', bg: 'rgba(217,119,6,.13)', fg: '#d97706' },
};
const STAGES = ['Demande reçue', 'Agent affecté', 'Intervention', 'Confirmation', 'Clôturée'];
const SECTORS = {
  'Bâtiment': ['Plomberie', 'Électricité', 'Maçonnerie', 'Peinture'],
  'Services techniques': ['Climatisation', 'Entretien', 'Informatique'],
};
const MONTHLY = [
  { m: 'Mai', v: 20000 }, { m: 'Juin', v: 0 }, { m: 'Juil.', v: 35000 },
  { m: 'Août', v: 60000 }, { m: 'Sept.', v: 0 }, { m: 'Oct.', v: 95000 },
];

const INIT_REQUESTS = [
  { id: 'DM-2026-041', service: 'Plomberie — fuite d’eau', sector: 'Bâtiment', agent: 'Jean-Marc Ndinga', place: 'Moungali, Brazzaville', date: '28 oct. 2026', amount: 45000, paid: 20000, stage: 2 },
  { id: 'DM-2026-038', service: 'Électricité — tableau', sector: 'Bâtiment', agent: 'Prisca Mbemba', place: 'Poto-Poto, Brazzaville', date: '20 oct. 2026', amount: 60000, paid: 60000, stage: 4 },
  { id: 'DM-2026-044', service: 'Peinture — salon', sector: 'Bâtiment', agent: 'En attente d’affectation', place: 'Talangaï, Brazzaville', date: '31 oct. 2026', amount: 0, paid: 0, stage: 0 },
  { id: 'DM-2026-029', service: 'Climatisation — entretien', sector: 'Services techniques', agent: 'Hervé Okemba', place: 'Bacongo, Brazzaville', date: '12 sept. 2026', amount: 35000, paid: 35000, stage: 4 },
];
const INIT_PAYMENTS = [
  { ref: 'PAY-7802', date: '28 oct. 2026', req: 'DM-2026-041', method: 'MTN Mobile Money', amount: 20000 },
  { ref: 'PAY-7781', date: '20 oct. 2026', req: 'DM-2026-038', method: 'Airtel Money', amount: 60000 },
  { ref: 'PAY-7790', date: '12 sept. 2026', req: 'DM-2026-029', method: 'MTN Mobile Money', amount: 35000 },
];
const INIT_CONVS = {
  c1: { name: 'Jean-Marc Ndinga', role: 'Agent · DM-2026-041', msgs: [
    { me: false, t: 'Bonjour, je passe demain matin vers 9 h pour la fuite.' },
    { me: true, t: 'Très bien, merci. Le portail sera ouvert.' },
    { me: false, t: 'Parfait. J’apporte le matériel nécessaire.' },
  ] },
  c2: { name: 'Support ALL BUSINESS', role: 'Assistance', msgs: [
    { me: false, t: 'Bonjour Marc, comment pouvons-nous vous aider aujourd’hui ?' },
  ] },
};
const INIT_CLAIMS = [
  { id: 'REC-012', subject: 'Retard d’intervention', req: 'DM-2026-038', status: 'Résolue', date: '22 oct. 2026', reply: 'Nous avons pris en compte votre remarque. Un geste commercial a été appliqué à votre prochaine demande.' },
];
const INIT_NOTIFS = [
  { id: 1, t: 'Votre agent est affecté à la demande DM-2026-041.', read: false },
  { id: 2, t: 'Un paiement de 20 000 FCFA a été enregistré.', read: false },
  { id: 3, t: 'Votre demande DM-2026-044 est en attente d’affectation.', read: true },
];

const statusOf = r => (r.stage >= 4 ? 'done' : r.stage === 0 ? 'wait' : 'run');
const unpaid = r => r.amount - r.paid;
const money = n => `${Math.round(n).toLocaleString('fr-FR')} FCFA`;
const initials = n => n.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

/* ============================================================
   CONTEXTE
============================================================ */
const AppCtx = createContext(null);
const useApp = () => useContext(AppCtx);

/* ============================================================
   ICÔNES ET COMPOSANTS DE BASE
============================================================ */
const Card = ({ t, children, style, onClick }) => (
  <div
    onClick={onClick}
    style={{
      background: t.surface, border: `1px solid ${t.line}`, borderRadius: 20, padding: 24,
      boxShadow: '0 1px 2px rgba(13,20,36,.04)', cursor: onClick ? 'pointer' : 'default',
      transition: 'transform .18s, box-shadow .18s', ...style,
    }}
  >
    {children}
  </div>
);

const Btn = ({ t, variant = 'primary', small, children, onClick, disabled, type = 'button', style }) => {
  const size = small
    ? { height: 34, padding: '0 14px', fontSize: 13, borderRadius: 10 }
    : { height: 42, padding: '0 18px', fontSize: 14, borderRadius: 12 };
  const look = variant === 'primary'
    ? { background: t.accent, color: '#ffffff', border: 0, boxShadow: `0 10px 22px -12px ${t.accent}` }
    : variant === 'ghost'
      ? { background: t.surface, color: t.text, border: `1px solid ${t.line}` }
      : { background: 'transparent', color: t.muted, border: 0 };
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        fontWeight: 650, whiteSpace: 'nowrap', cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.4 : 1, ...size, ...look, ...style,
      }}
    >
      {children}
    </button>
  );
};

const Badge = ({ status, onClick }) => {
  const m = STATUS_META[status];
  return (
    <button
      onClick={e => { e.stopPropagation(); onClick && onClick(status); }}
      title={onClick ? `Voir les demandes « ${m.label} »` : undefined}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 7, height: 26, padding: '0 11px',
        borderRadius: 999, border: 0, background: m.bg, color: m.fg, fontSize: 12.5,
        fontWeight: 650, cursor: onClick ? 'pointer' : 'default', whiteSpace: 'nowrap',
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: 99, background: m.fg }} />
      {m.label}
    </button>
  );
};

const Field = ({ t, label, error, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 18 }}>
    <label style={{ fontSize: 12.5, fontWeight: 650, color: t.muted }}>{label}</label>
    {children}
    {error && <span style={{ color: '#dc2626', fontSize: 12.5 }}>{error}</span>}
  </div>
);

const inputStyle = t => ({
  width: '100%', padding: '11px 13px', borderRadius: 10, border: `1px solid ${t.line}`,
  background: t.surface2, color: t.text, outline: 'none', fontSize: 14, boxSizing: 'border-box',
  fontFamily: 'inherit',
});

const PageHead = ({ t, title, subtitle, actions }) => (
  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 18, flexWrap: 'wrap', margin: '14px 0 28px' }}>
    <div>
      <h1 style={{ margin: 0, fontSize: 28, fontWeight: 740, letterSpacing: '-0.024em', color: t.text }}>{title}</h1>
      {subtitle && <p style={{ margin: '6px 0 0', color: t.muted, fontSize: 14.5 }}>{subtitle}</p>}
    </div>
    {actions}
  </div>
);

const SectionTitle = ({ t, children, action }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
    <h2 style={{ margin: 0, fontSize: 15, fontWeight: 650, color: t.text }}>{children}</h2>
    {action}
  </div>
);

const Toast = ({ t, msg }) => msg ? (
  <div style={{
    position: 'fixed', right: 28, bottom: 28, zIndex: 100, background: t.ink, color: t.inkText,
    padding: '14px 18px', borderRadius: 14, boxShadow: '0 24px 48px -16px rgba(0,0,0,.45)',
    display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, fontWeight: 600,
  }}>
    <Check size={18} /> {msg}
  </div>
) : null;

/* ============================================================
   BARRE LATÉRALE (couleurs fixes)
============================================================ */
function Sidebar() {
  const { page, go, collapsed, setCollapsed, requests } = useApp();
  const pending = requests.filter(r => statusOf(r) !== 'done').length;
  const items = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'new', label: 'Nouvelle demande', icon: PlusCircle },
    { id: 'requests', label: 'Mes demandes', icon: ListChecks },
    { id: 'missions', label: 'Suivi des missions', icon: MapPin, count: pending },
    { id: 'payments', label: 'Paiements et factures', icon: Wallet },
    { id: 'messages', label: 'Messagerie', icon: MessageSquare },
    { id: 'claims', label: 'Réclamations', icon: Flag },
    { id: 'history', label: 'Historique', icon: History },
    { id: 'profile', label: 'Mon profil', icon: User },
    { id: 'settings', label: 'Paramètres', icon: Settings },
  ];
  const w = collapsed ? 80 : 268;
  return (
    <aside style={{
      width: w, minWidth: w, height: '100vh', position: 'sticky', top: 0, overflowY: 'auto', overflowX: 'hidden',
      background: SIDE.bg, borderRight: `1px solid ${SIDE.line}`, padding: '20px 14px', alignSelf: 'flex-start',
      boxShadow: '8px 0 28px -16px rgba(0,0,0,.55), inset -1px 0 0 rgba(255,255,255,.04)', zIndex: 40,
      display: 'flex', flexDirection: 'column', gap: 3, transition: 'width .25s ease, min-width .25s ease', boxSizing: 'border-box',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'space-between', gap: 8, padding: '2px 6px 26px', flexDirection: collapsed ? 'column' : 'row' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 12, background: '#fff', color: SIDE.bg, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 13, letterSpacing: 0.4, flex: 'none' }}>AB</div>
          {!collapsed && <div style={{ fontWeight: 780, fontSize: 15, color: SIDE.hi, whiteSpace: 'nowrap' }}>ALL<span style={{ fontWeight: 500, color: '#bfdbfe' }}>BUSINESS</span></div>}
        </div>
        <button onClick={() => setCollapsed(!collapsed)} title={collapsed ? 'Agrandir' : 'Réduire'} style={{ width: 32, height: 32, borderRadius: 9, border: 0, background: 'transparent', color: SIDE.text, cursor: 'pointer', display: 'grid', placeItems: 'center', marginTop: collapsed ? 14 : 0 }}>
          {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
        </button>
      </div>

      {items.map(it => {
        const on = page === it.id;
        const Icon = it.icon;
        return (
          <button key={it.id} onClick={() => go(it.id)} title={it.label} style={{
            position: 'relative', display: 'flex', alignItems: 'center', gap: 12, width: '100%',
            padding: collapsed ? '9px 0' : '9px 10px', justifyContent: collapsed ? 'center' : 'flex-start',
            border: 0, borderRadius: 12, background: on ? SIDE.active : 'transparent',
            color: on ? '#ffffff' : SIDE.text, cursor: 'pointer', fontSize: 14, fontWeight: 550, whiteSpace: 'nowrap',
            boxShadow: on ? `inset 3px 0 0 ${SIDE.accent}` : 'none',
          }}>
            <Icon size={19} />
            {!collapsed && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.label}</span>}
            {!collapsed && it.count > 0 && (
              <span
                role="button"
                title="Voir les missions en cours"
                onClick={e => { e.stopPropagation(); go('missions'); }}
                style={{ marginLeft: 'auto', minWidth: 24, height: 21, padding: '0 7px', borderRadius: 999, background: SIDE.chip, color: '#ffffff', fontSize: 11.5, fontWeight: 750, display: 'grid', placeItems: 'center', cursor: 'pointer' }}
              >
                {it.count}
              </span>
            )}
          </button>
        );
      })}
    </aside>
  );
}

/* ============================================================
   BARRE SUPÉRIEURE
============================================================ */
function Topbar() {
  const { t, dark, setTheme, notifs, setNotifs, user, go, notifOpen, setNotifOpen, menuOpen, setMenuOpen, logout } = useApp();
  const unread = notifs.filter(n => !n.read).length;
  const iconBtn = {
    position: 'relative', width: 40, height: 40, borderRadius: 12, border: `1px solid ${t.line}`,
    background: t.surface, color: t.muted, display: 'grid', placeItems: 'center', cursor: 'pointer',
  };
  const pop = {
    position: 'absolute', right: 0, top: 50, background: t.surface, border: `1px solid ${t.line}`,
    borderRadius: 16, boxShadow: '0 30px 60px -24px rgba(13,20,36,.4)', padding: 8, zIndex: 60,
  };
  return (
    <header style={{
      position: 'sticky', top: 0, zIndex: 30, height: 70, display: 'flex', alignItems: 'center',
      justifyContent: 'flex-end', gap: 10, padding: '0 40px', background: t.bg, borderBottom: `1px solid ${t.line}`,
    }}>
      <button style={iconBtn} title="Basculer le thème" onClick={() => setTheme(dark ? 'light' : 'dark')}>
        {dark ? <Sun size={18} /> : <Moon size={18} />}
      </button>

      <div data-pop style={{ position: 'relative' }}>
        <button style={iconBtn} title="Notifications" onClick={() => { setNotifOpen(!notifOpen); setMenuOpen(false); }}>
          <Bell size={18} />
          {unread > 0 && (
            <span style={{ position: 'absolute', top: -5, right: -5, minWidth: 19, height: 19, padding: '0 5px', borderRadius: 999, background: '#dc2626', color: '#fff', fontSize: 10.5, fontWeight: 800, display: 'grid', placeItems: 'center', border: `2px solid ${t.bg}` }}>{unread}</span>
          )}
        </button>
        {notifOpen && (
          <div style={{ ...pop, width: 360 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px 10px' }}>
              <b style={{ color: t.text }}>Notifications</b>
              <button onClick={() => setNotifs(notifs.map(n => ({ ...n, read: true })))} style={{ background: 'none', border: 0, color: t.muted, fontSize: 12.5, cursor: 'pointer', fontWeight: 600 }}>Tout marquer comme lu</button>
            </div>
            {notifs.map(n => (
              <div key={n.id} style={{ display: 'flex', gap: 12, padding: '11px 14px', borderRadius: 10, fontSize: 13.5, background: n.read ? 'transparent' : t.surface2, color: t.text }}>
                <span style={{ width: 7, height: 7, borderRadius: 99, marginTop: 7, flex: 'none', background: n.read ? t.faint : t.accent }} />
                {n.t}
              </div>
            ))}
          </div>
        )}
      </div>

      <div data-pop style={{ position: 'relative' }}>
        <button onClick={() => { setMenuOpen(!menuOpen); setNotifOpen(false); }} style={{
          display: 'flex', alignItems: 'center', gap: 10, height: 40, padding: '0 14px 0 4px', borderRadius: 12,
          border: `1px solid ${t.line}`, background: t.surface, cursor: 'pointer', color: t.text,
        }}>
          <span style={{ width: 32, height: 32, borderRadius: 10, background: SIDE.bg, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 12 }}>
            {initials(`${user.first} ${user.last}`)}
          </span>
          <b style={{ fontSize: 13.5, fontWeight: 650, whiteSpace: 'nowrap' }}>{user.first} {user.last}</b>
        </button>
        {menuOpen && (
          <div style={{ ...pop, width: 250 }}>
            <div style={{ padding: '12px 14px 10px' }}>
              <b style={{ color: t.text }}>{user.first} {user.last}</b>
              <div style={{ fontSize: 12.5, color: t.muted }}>{user.email}</div>
            </div>
            {[
              { p: 'profile', label: 'Mon profil', icon: User },
              { p: 'settings', label: 'Paramètres', icon: Settings },
            ].map(i => (
              <button key={i.p} onClick={() => go(i.p)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 14px', border: 0, background: 'none', borderRadius: 10, cursor: 'pointer', color: t.text, fontWeight: 550, textAlign: 'left' }}>
                <i.icon size={18} /> {i.label}
              </button>
            ))}
            <button onClick={logout} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 14px', border: 0, background: 'none', borderRadius: 10, cursor: 'pointer', color: '#dc2626', fontWeight: 550, textAlign: 'left' }}>
              <LogOut size={18} /> Déconnexion
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

/* ============================================================
   TABLEAU DE BORD
============================================================ */
function Dashboard() {
  const { t, requests, payments, go, setFilter, user } = useApp();
  const total = requests.length;
  const run = requests.filter(r => statusOf(r) === 'run').length;
  const done = requests.filter(r => statusOf(r) === 'done').length;
  const wait = requests.filter(r => statusOf(r) === 'wait').length;
  const due = requests.reduce((s, r) => s + unpaid(r), 0);
  const active = requests.filter(r => statusOf(r) === 'run');
  const donut = [
    { name: 'Terminées', value: done, color: '#10b981', key: 'done' },
    { name: 'En cours', value: run, color: '#3b82f6', key: 'run' },
    { name: 'En attente', value: wait, color: '#d97706', key: 'wait' },
  ];
  const openFilter = key => { setFilter(key); go('requests'); };

  const kpis = [
    { label: 'Demandes', value: total, hint: 'Au total', to: 'requests', color: '#3b82f6', series: [3, 4, 4, 5, 6, 6, total] },
    { label: 'En cours', value: run, hint: 'Interventions actives', to: 'missions', color: '#0ea5e9', series: [1, 1, 2, 2, 1, 2, run] },
    { label: 'Terminées', value: done, hint: 'Clôturées', to: 'history', color: '#10b981', series: [0, 1, 1, 2, 2, 3, done] },
    { label: 'Solde à payer', value: money(due), hint: 'Reste à régler', to: 'payments', color: '#d97706', series: [40, 30, 30, 20, 25, 15, 10] },
  ];

  const quick = [
    { id: 'new', label: 'Nouvelle demande', hint: 'Décrire un besoin en trois étapes', icon: PlusCircle },
    { id: 'requests', label: 'Mes demandes', hint: 'Suivre toutes vos demandes', icon: ListChecks },
    { id: 'missions', label: 'Suivi des missions', hint: `${run} intervention${run > 1 ? 's' : ''} en cours`, icon: MapPin },
    { id: 'payments', label: 'Paiements', hint: 'Régler et télécharger les reçus', icon: Wallet },
    { id: 'messages', label: 'Messagerie', hint: `${Object.keys(INIT_CONVS).length} conversations`, icon: MessageSquare },
    { id: 'claims', label: 'Réclamations', hint: 'Signaler un problème', icon: Flag },
    { id: 'history', label: 'Historique', hint: 'Interventions clôturées', icon: History },
    { id: 'profile', label: 'Mon profil', hint: 'Informations et justificatifs', icon: User },
  ];

  return (
    <div>
      {/* Bandeau d'accueil */}
      <section style={{
        position: 'relative', overflow: 'hidden', borderRadius: 24, padding: '34px 36px', marginBottom: 26,
        background: 'linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 55%, #2563eb 100%)', color: '#f4f7fc',
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 24, flexWrap: 'wrap',
      }}>
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'repeating-linear-gradient(90deg, transparent 0 79px, rgba(255,255,255,.035) 79px 80px)' }} />
        <div style={{ position: 'absolute', right: -120, top: -150, width: 360, height: 360, borderRadius: 999, background: '#60a5fa', opacity: 0.25, pointerEvents: 'none' }} />
        <div style={{ position: 'relative' }}>
          <div style={{ fontSize: 11.5, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#bfdbfe', fontWeight: 650 }}>Espace client</div>
          <h1 style={{ margin: '8px 0 0', fontSize: 30, fontWeight: 740, color: '#fff', letterSpacing: '-0.024em' }}>Bonjour, {user.first}</h1>
          <p style={{ margin: '10px 0 0', color: '#dbeafe', fontSize: 15 }}>
            {active.length} intervention{active.length > 1 ? 's' : ''} en cours · solde restant {money(due)}
          </p>
        </div>
        <div style={{ position: 'relative', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Btn t={{ ...t, ink: '#ffffff', inkText: '#0b1220' }} onClick={() => go('new')}><PlusCircle size={17} /> Nouvelle demande</Btn>
          <button onClick={() => go('payments')} style={{ height: 42, padding: '0 18px', borderRadius: 12, border: '1px solid #60a5fa', background: 'rgba(255,255,255,.14)', color: '#ffffff', fontWeight: 650, cursor: 'pointer' }}>Régler un solde</button>
        </div>
      </section>

      {/* Indicateurs avec tendance */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 20, marginBottom: 28 }}>
        {kpis.map(k => (
          <Card key={k.label} t={t} onClick={() => go(k.to)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ fontSize: 13, color: t.muted, fontWeight: 550 }}>{k.label}</div>
            <div style={{ fontSize: 30, fontWeight: 760, letterSpacing: '-0.04em', color: t.text, lineHeight: 1 }}>{k.value}</div>
            <div style={{ height: 44, marginLeft: -4, marginRight: -4 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={k.series.map((v, i) => ({ i, v }))} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id={`g-${k.label.replace(/\W/g, '')}`} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor={k.color} stopOpacity={0.25} />
                      <stop offset="100%" stopColor={k.color} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <Area type="monotone" dataKey="v" stroke={k.color} strokeWidth={2} fill={`url(#g-${k.label.replace(/\W/g, '')})`} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div style={{ fontSize: 12.5, color: t.faint }}>{k.hint}</div>
          </Card>
        ))}
      </div>

      {/* Accès rapide */}
      <section style={{ marginBottom: 28 }}>
        <SectionTitle t={t}>Accès rapide</SectionTitle>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12 }}>
          {quick.map(q => (
            <button key={q.id} onClick={() => go(q.id)} style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px', textAlign: 'left', cursor: 'pointer',
              background: t.surface, border: `1px solid ${t.line}`, borderRadius: 16, color: t.text,
            }}>
              <span style={{ width: 42, height: 42, borderRadius: 12, display: 'grid', placeItems: 'center', background: t.accentSoft, color: t.accent, flex: 'none' }}>
                <q.icon size={20} />
              </span>
              <span style={{ minWidth: 0 }}>
                <b style={{ display: 'block', fontSize: 14.5, fontWeight: 650 }}>{q.label}</b>
                <small style={{ color: t.muted, fontSize: 12.5 }}>{q.hint}</small>
              </span>
              <ArrowRight size={16} style={{ marginLeft: 'auto', color: t.faint, flex: 'none' }} />
            </button>
          ))}
        </div>
      </section>

      {/* Graphiques */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(300px, 1fr)', gap: 20, marginBottom: 28 }}>
        <Card t={t}>
          <SectionTitle t={t} action={<span style={{ fontSize: 12, color: t.muted, background: t.surface2, border: `1px solid ${t.line}`, borderRadius: 999, padding: '3px 10px' }}>6 derniers mois</span>}>
            Dépenses mensuelles
          </SectionTitle>
          <div style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={MONTHLY} margin={{ top: 10, right: 6, bottom: 0, left: 6 }}>
                <XAxis dataKey="m" axisLine={false} tickLine={false} tick={{ fill: t.faint, fontSize: 12 }} />
                <Tooltip cursor={{ fill: t.surface2 }} formatter={v => money(v)} contentStyle={{ background: t.surface, border: `1px solid ${t.line}`, borderRadius: 10, color: t.text }} />
                <Bar dataKey="v" radius={[10, 10, 4, 4]} barSize={44}>
                  {MONTHLY.map((_, i) => <Cell key={i} fill={i === MONTHLY.length - 1 ? t.ink : t.line} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card t={t}>
          <SectionTitle t={t}>Répartition des demandes</SectionTitle>
          <div style={{ position: 'relative', width: 200, height: 200, margin: '0 auto' }}>
            <PieChart width={200} height={200}>
              <Pie data={donut.some(d => d.value) ? donut : [{ name: 'vide', value: 1, color: t.line }]} dataKey="value" innerRadius={66} outerRadius={88} paddingAngle={donut.filter(d => d.value).length > 1 ? 3 : 0} stroke="none" startAngle={90} endAngle={-270} isAnimationActive={false}>
                {(donut.some(d => d.value) ? donut : [{ color: t.line }]).map((d, i) => <Cell key={i} fill={d.color} />)}
              </Pie>
            </PieChart>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
              <div style={{ fontSize: 38, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1, color: t.text }}>{total}</div>
              <div style={{ fontSize: 12, color: t.muted, marginTop: 6 }}>demandes au total</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 18 }}>
            {donut.map(d => (
              <button key={d.key} onClick={() => openFilter(d.key)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 10px', border: 0, background: 'none', borderRadius: 10, cursor: 'pointer', color: t.muted, fontSize: 13.5, fontWeight: 550 }}>
                <span style={{ width: 10, height: 10, borderRadius: 99, background: d.color }} />
                {d.name}
                <b style={{ marginLeft: 'auto', color: t.text, fontWeight: 750 }}>{d.value}</b>
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* Interventions et notifications */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(300px, 1fr)', gap: 20, marginBottom: 28 }}>
        <Card t={t}>
          <SectionTitle t={t} action={<button onClick={() => go('missions')} style={{ background: 'none', border: 0, color: t.muted, fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>Tout voir</button>}>
            Interventions en cours
          </SectionTitle>
          {active.length === 0 && <div style={{ color: t.muted, padding: '20px 0' }}>Aucune intervention en cours.</div>}
          {active.map(r => (
            <div key={r.id} onClick={() => go('request', { sel: r.id })} style={{ padding: 16, margin: '0 -16px', borderRadius: 14, cursor: 'pointer', borderBottom: `1px solid ${t.line}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
                <b style={{ color: t.text }}>{r.service}</b>
                <span style={{ fontSize: 12.5, color: t.faint, fontVariantNumeric: 'tabular-nums' }}>{r.id}</span>
              </div>
              <div style={{ height: 6, borderRadius: 99, background: t.line, overflow: 'hidden' }}>
                <div style={{ width: `${(r.stage / 4) * 100}%`, height: '100%', borderRadius: 99, background: t.ink, transition: 'width .6s ease' }} />
              </div>
              <div style={{ fontSize: 12.5, color: t.muted, marginTop: 8 }}>{STAGES[r.stage]} · {r.agent}</div>
            </div>
          ))}
        </Card>

        <Card t={t}>
          <SectionTitle t={t}>Activité récente</SectionTitle>
          {payments.slice(0, 3).map(p => (
            <div key={p.ref} style={{ display: 'flex', gap: 12, padding: '12px 0', borderBottom: `1px solid ${t.line}` }}>
              <span style={{ width: 34, height: 34, borderRadius: 10, background: t.accentSoft, color: t.accent, display: 'grid', placeItems: 'center', flex: 'none' }}><Wallet size={16} /></span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 650, color: t.text, fontSize: 13.5 }}>Paiement {money(p.amount)}</div>
                <div style={{ fontSize: 12.5, color: t.muted }}>{p.method} · {p.date}</div>
              </div>
            </div>
          ))}
        </Card>
      </div>

      {/* Dernières demandes */}
      <section>
        <SectionTitle t={t} action={<button onClick={() => go('requests')} style={{ background: 'none', border: 0, color: t.muted, fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>Toutes les demandes</button>}>
          Dernières demandes
        </SectionTitle>
        <RequestTable rows={requests.slice(0, 3)} />
      </section>
    </div>
  );
}

/* ============================================================
   TABLEAU DES DEMANDES (réutilisé)
============================================================ */
function RequestTable({ rows }) {
  const { t, go, setFilter } = useApp();
  const th = { textAlign: 'left', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.09em', color: t.accent, padding: '14px 20px', background: t.accentSoft, borderBottom: `1px solid ${t.line}`, fontWeight: 700, whiteSpace: 'nowrap' };
  const td = { padding: '15px 20px', borderBottom: `1px solid ${t.line}`, whiteSpace: 'nowrap', color: t.text, fontSize: 14 };
  return (
    <div style={{ background: t.surface, border: `1px solid ${t.line}`, borderRadius: 20, overflow: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>{['Référence', 'Service', 'Agent', 'Date', 'Montant', 'Statut'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={6} style={{ ...td, textAlign: 'center', color: t.muted }}>Aucune demande.</td></tr>}
          {rows.map(r => (
            <tr key={r.id} onClick={() => go('request', { sel: r.id })} style={{ cursor: 'pointer' }}>
              <td style={{ ...td, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{r.id}</td>
              <td style={td}>{r.service}</td>
              <td style={{ ...td, color: t.muted }}>{r.agent}</td>
              <td style={{ ...td, color: t.muted }}>{r.date}</td>
              <td style={{ ...td, fontVariantNumeric: 'tabular-nums' }}>{r.amount ? money(r.amount) : '—'}</td>
              <td style={td}><Badge status={statusOf(r)} onClick={s => { setFilter(s); go('requests'); }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ============================================================
   NOUVELLE DEMANDE (assistant en 3 étapes)
============================================================ */
function NewRequest() {
  const { t, setRequests, requests, go, toast } = useApp();
  const [step, setStep] = useState(1);
  const [d, setD] = useState({ sector: 'Bâtiment', service: SECTORS['Bâtiment'][0], desc: '', place: 'Moungali, Brazzaville', date: '' });
  const [errors, setErrors] = useState({});
  const set = (k, v) => setD(prev => ({ ...prev, [k]: v }));

  const next = () => {
    const e = {};
    if (step === 2) {
      if (d.desc.trim().length < 20) e.desc = 'Décrivez le besoin en 20 caractères au minimum.';
      if (!d.place.trim()) e.place = 'Indiquez le lieu.';
      if (!d.date) e.date = 'Choisissez une date.';
    }
    setErrors(e);
    if (Object.keys(e).length === 0) setStep(s => s + 1);
  };

  const submit = () => {
    const id = `DM-2026-${String(50 + requests.length).padStart(3, '0')}`;
    setRequests([{ id, service: d.service, sector: d.sector, agent: 'En attente d’affectation', place: d.place, date: 'aujourd’hui', amount: 0, paid: 0, stage: 0 }, ...requests]);
    toast(`Demande ${id} enregistrée.`);
    go('requests');
  };

  const labels = ['Secteur et service', 'Besoin et lieu', 'Vérification'];
  return (
    <div>
      <PageHead t={t} title="Nouvelle demande" subtitle="Trois étapes suffisent pour décrire votre besoin." />
      <Card t={t} style={{ maxWidth: 820, margin: 0 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 28 }}>
          {labels.map((l, i) => {
            const on = step === i + 1;
            return (
              <div key={l} style={{ padding: '14px 16px', borderRadius: 12, background: t.surface2, border: `1px solid ${on ? t.text : t.line}`, color: on ? t.text : t.faint }}>
                <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 700, marginBottom: 2 }}>Étape {i + 1}</div>
                <div style={{ fontSize: 13.5 }}>{l}</div>
              </div>
            );
          })}
        </div>

        {step === 1 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0 18px' }}>
            <Field t={t} label="Secteur">
              <select style={inputStyle(t)} value={d.sector} onChange={e => setD({ ...d, sector: e.target.value, service: SECTORS[e.target.value][0] })}>
                {Object.keys(SECTORS).map(s => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field t={t} label="Service">
              <select style={inputStyle(t)} value={d.service} onChange={e => set('service', e.target.value)}>
                {SECTORS[d.sector].map(s => <option key={s}>{s}</option>)}
              </select>
            </Field>
          </div>
        )}

        {step === 2 && (
          <>
            <Field t={t} label="Description du besoin" error={errors.desc}>
              <textarea style={{ ...inputStyle(t), minHeight: 120, resize: 'vertical' }} value={d.desc} placeholder="Décrivez le problème en quelques phrases (20 caractères minimum)" onChange={e => set('desc', e.target.value)} />
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0 18px' }}>
              <Field t={t} label="Lieu d’intervention" error={errors.place}>
                <input style={inputStyle(t)} value={d.place} onChange={e => set('place', e.target.value)} />
              </Field>
              <Field t={t} label="Date souhaitée" error={errors.date}>
                <input type="date" style={inputStyle(t)} value={d.date} onChange={e => set('date', e.target.value)} />
              </Field>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 36, padding: '0 13px', borderRadius: 10, border: `1px dashed ${t.line}`, color: t.muted, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              <Paperclip size={15} /> Joindre des photos
              <input type="file" multiple accept="image/*,.pdf" style={{ display: 'none' }} />
            </label>
          </>
        )}

        {step === 3 && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
              {[['Secteur', d.sector], ['Service', d.service], ['Lieu', d.place], ['Date souhaitée', d.date || '—']].map(([k, v]) => (
                <div key={k} style={{ background: t.surface2, border: `1px solid ${t.line}`, borderRadius: 12, padding: '14px 16px' }}>
                  <div style={{ fontSize: 12, color: t.faint, marginBottom: 3 }}>{k}</div>
                  <div style={{ fontWeight: 650, color: t.text }}>{v}</div>
                </div>
              ))}
            </div>
            <p style={{ color: t.muted, margin: '20px 0 22px' }}>{d.desc}</p>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '13px 15px', borderRadius: 12, background: t.surface2, border: `1px solid ${t.line}`, color: t.muted, fontSize: 13.5 }}>
              <ShieldCheck size={18} style={{ flex: 'none', marginTop: 1 }} />
              Votre demande sera transmise à l’équipe. Le montant final est confirmé après affectation de l’agent.
            </div>
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 26 }}>
          {step > 1 ? <Btn t={t} variant="ghost" onClick={() => setStep(s => s - 1)}><ChevronLeft size={16} /> Retour</Btn> : <span />}
          {step < 3
            ? <Btn t={t} onClick={next}>Continuer <ArrowRight size={16} /></Btn>
            : <Btn t={t} onClick={submit}><Check size={16} /> Enregistrer la demande</Btn>}
        </div>
      </Card>
    </div>
  );
}

/* ============================================================
   MES DEMANDES
============================================================ */
function Requests() {
  const { t, requests, go, filter, setFilter } = useApp();
  const [q, setQ] = useState('');
  const filters = [['all', 'Toutes'], ['wait', 'En attente'], ['run', 'En cours'], ['done', 'Terminées']];
  const rows = useMemo(() => requests
    .filter(r => filter === 'all' || statusOf(r) === filter)
    .filter(r => (r.service + r.id + r.agent).toLowerCase().includes(q.toLowerCase())),
  [requests, filter, q]);
  return (
    <div>
      <PageHead t={t} title="Mes demandes" subtitle="Retrouvez toutes vos demandes et leur avancement."
        actions={<Btn t={t} onClick={() => go('new')}><PlusCircle size={17} /> Nouvelle demande</Btn>} />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 20 }}>
        {filters.map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} style={{
            height: 34, padding: '0 14px', borderRadius: 999, border: 0, cursor: 'pointer', fontSize: 13, fontWeight: 650,
            background: filter === k ? t.ink : t.surface, color: filter === k ? t.inkText : t.muted,
            boxShadow: filter === k ? 'none' : `inset 0 0 0 1px ${t.line}`,
          }}>{l}</button>
        ))}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Filtrer par service, référence ou agent" style={{ ...inputStyle(t), width: 300, marginLeft: 'auto', height: 34, padding: '0 12px', borderRadius: 999 }} />
      </div>
      <RequestTable rows={rows} />
    </div>
  );
}

/* ============================================================
   DÉTAIL D’UNE DEMANDE
============================================================ */
function RequestDetail() {
  const { t, requests, go, sel } = useApp();
  const r = requests.find(x => x.id === sel);
  if (!r) return <Requests />;
  const cell = (k, v) => (
    <div style={{ background: t.surface2, border: `1px solid ${t.line}`, borderRadius: 12, padding: '14px 16px' }}>
      <div style={{ fontSize: 12, color: t.faint, marginBottom: 3 }}>{k}</div>
      <div style={{ fontWeight: 650, color: t.text, fontVariantNumeric: 'tabular-nums' }}>{v}</div>
    </div>
  );
  return (
    <div>
      <button onClick={() => go('requests')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 0, color: t.muted, cursor: 'pointer', fontWeight: 600, marginBottom: 10, padding: 0 }}>
        <ChevronLeft size={16} /> Mes demandes
      </button>
      <PageHead t={t} title={r.service} subtitle={`${r.id} · ${r.date}`} actions={<Badge status={statusOf(r)} />} />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(300px, 1fr)', gap: 20 }}>
        <Card t={t}>
          <SectionTitle t={t}>Détails</SectionTitle>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
            {cell('Agent', r.agent)}
            {cell('Lieu', r.place)}
            {cell('Secteur', r.sector)}
            {cell('Montant total', r.amount ? money(r.amount) : 'À confirmer')}
            {cell('Payé', money(r.paid))}
            {cell('Reste à payer', money(unpaid(r)))}
          </div>
        </Card>
        <Card t={t}>
          <SectionTitle t={t}>Étapes</SectionTitle>
          {STAGES.map((s, i) => {
            const done = i < r.stage, cur = i === r.stage;
            return (
              <div key={s} style={{ display: 'flex', gap: 16, position: 'relative', paddingBottom: i < STAGES.length - 1 ? 22 : 0 }}>
                {i < STAGES.length - 1 && <span style={{ position: 'absolute', left: 11, top: 26, bottom: 0, width: 2, background: done ? t.ink : t.line }} />}
                <span style={{
                  width: 24, height: 24, borderRadius: 99, display: 'grid', placeItems: 'center', flex: 'none', zIndex: 1,
                  background: done ? t.ink : t.surface, border: `2px solid ${done || cur ? t.ink : t.line}`, color: t.inkText,
                }}>
                  {done ? <Check size={13} /> : cur ? <span style={{ width: 8, height: 8, borderRadius: 99, background: t.ink }} /> : null}
                </span>
                <div style={{ fontWeight: done || cur ? 650 : 550, color: done || cur ? t.text : t.faint, paddingTop: 2 }}>{s}</div>
              </div>
            );
          })}
        </Card>
      </div>
    </div>
  );
}

/* ============================================================
   SUIVI DES MISSIONS
============================================================ */
function Missions() {
  const { t, requests, setRequests, go, toast } = useApp();
  const list = requests.filter(r => statusOf(r) !== 'done');
  const confirm = id => {
    setRequests(requests.map(r => (r.id === id ? { ...r, stage: 4 } : r)));
    toast('Exécution confirmée. Merci.');
  };
  return (
    <div>
      <PageHead t={t} title="Suivi des missions" subtitle="Suivez vos interventions et confirmez leur réalisation." />
      <div style={{ display: 'grid', gap: 20 }}>
        {list.length === 0 && <Card t={t}><div style={{ color: t.muted, textAlign: 'center', padding: 24 }}>Aucune mission en cours.</div></Card>}
        {list.map(r => (
          <Card key={r.id} t={t}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, color: t.text }}>{r.service}</h2>
                <div style={{ fontSize: 12.5, color: t.faint, marginTop: 4 }}>{r.id} · {r.date}</div>
              </div>
              <Badge status={statusOf(r)} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, margin: '20px 0' }}>
              {[['Agent', r.agent], ['Lieu', r.place], ['Reste à payer', money(unpaid(r))]].map(([k, v]) => (
                <div key={k} style={{ background: t.surface2, border: `1px solid ${t.line}`, borderRadius: 12, padding: '13px 15px' }}>
                  <div style={{ fontSize: 12, color: t.faint, marginBottom: 3 }}>{k}</div>
                  <div style={{ fontWeight: 650, color: t.text }}>{v}</div>
                </div>
              ))}
            </div>
            <div style={{ height: 6, borderRadius: 99, background: t.line, overflow: 'hidden' }}>
              <div style={{ width: `${(r.stage / 4) * 100}%`, height: '100%', background: t.ink, borderRadius: 99 }} />
            </div>
            <div style={{ fontSize: 12.5, color: t.muted, margin: '8px 0 18px' }}>Étape actuelle : <b style={{ color: t.text }}>{STAGES[r.stage]}</b></div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {r.stage === 3 && <Btn t={t} small onClick={() => confirm(r.id)}><Check size={15} /> Confirmer l’exécution</Btn>}
              <Btn t={t} small variant="ghost" onClick={() => toast('Signalement ouvert dans les réclamations.')}><Flag size={15} /> Signaler un problème</Btn>
              <Btn t={t} small variant="ghost" onClick={() => go('messages')}><MessageSquare size={15} /> Écrire à l’agent</Btn>
              <Btn t={t} small variant="ghost" onClick={() => go('request', { sel: r.id })}>Détails</Btn>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

/* ============================================================
   PAIEMENTS ET FACTURES
============================================================ */
function Payments() {
  const { t, requests, payments, toast } = useApp();
  const open = requests.filter(r => unpaid(r) > 0);
  const [reqId, setReqId] = useState(open[0] ? open[0].id : '');
  const [method, setMethod] = useState('MTN Mobile Money');
  const bal = open.reduce((s, r) => s + unpaid(r), 0);
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const total = requests.reduce((s, r) => s + r.amount, 0);

  const receipt = p => {
    const url = URL.createObjectURL(new Blob([`ALL BUSINESS — Reçu\nRéférence : ${p.ref}\nDemande : ${p.req}\nDate : ${p.date}\nMoyen : ${p.method}\nMontant : ${money(p.amount)}\n`], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `recu-${p.ref}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const kpis = [
    { l: 'Montant total', v: money(total), h: 'Toutes demandes' },
    { l: 'Payé', v: money(paid), h: 'Paiements reçus' },
    { l: 'Solde restant', v: money(bal), h: 'À régler' },
  ];
  return (
    <div>
      <PageHead t={t} title="Paiements et factures" subtitle="Réglez vos interventions par MTN Mobile Money ou Airtel Money." />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 20, marginBottom: 24 }}>
        {kpis.map(k => (
          <Card key={k.l} t={t}>
            <div style={{ fontSize: 13, color: t.muted, fontWeight: 550 }}>{k.l}</div>
            <div style={{ fontSize: 26, fontWeight: 760, letterSpacing: '-0.035em', color: t.text, margin: '10px 0 4px', fontVariantNumeric: 'tabular-nums' }}>{k.v}</div>
            <div style={{ fontSize: 12.5, color: t.faint }}>{k.h}</div>
          </Card>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(300px, 1fr)', gap: 20 }}>
        <div>
          <SectionTitle t={t}>Historique des paiements</SectionTitle>
          <div style={{ background: t.surface, border: `1px solid ${t.line}`, borderRadius: 20, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Référence', 'Date', 'Demande', 'Moyen', 'Montant', 'Reçu'].map(h => (
                <th key={h} style={{ textAlign: 'left', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.09em', color: t.accent, padding: '14px 20px', background: t.accentSoft, borderBottom: `1px solid ${t.line}`, fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>
              ))}</tr></thead>
              <tbody>
                {payments.map(p => (
                  <tr key={p.ref}>
                    <td style={{ padding: '15px 20px', borderBottom: `1px solid ${t.line}`, fontWeight: 700, color: t.text, whiteSpace: 'nowrap' }}>{p.ref}</td>
                    <td style={{ padding: '15px 20px', borderBottom: `1px solid ${t.line}`, color: t.muted, whiteSpace: 'nowrap' }}>{p.date}</td>
                    <td style={{ padding: '15px 20px', borderBottom: `1px solid ${t.line}`, color: t.muted, whiteSpace: 'nowrap' }}>{p.req}</td>
                    <td style={{ padding: '15px 20px', borderBottom: `1px solid ${t.line}`, color: t.text, whiteSpace: 'nowrap' }}>{p.method}</td>
                    <td style={{ padding: '15px 20px', borderBottom: `1px solid ${t.line}`, fontWeight: 700, color: t.text, whiteSpace: 'nowrap' }}>{money(p.amount)}</td>
                    <td style={{ padding: '15px 20px', borderBottom: `1px solid ${t.line}` }}><Btn t={t} small variant="ghost" onClick={() => receipt(p)}><Download size={14} /> Reçu</Btn></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <Card t={t}>
          <SectionTitle t={t}>Régler une demande</SectionTitle>
          <Field t={t} label="Demande">
            <select style={inputStyle(t)} value={reqId} onChange={e => setReqId(e.target.value)}>
              {open.length === 0 && <option>Aucun solde</option>}
              {open.map(r => <option key={r.id} value={r.id}>{r.id} — {money(unpaid(r))}</option>)}
            </select>
          </Field>
          <Field t={t} label="Moyen de paiement">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {['MTN Mobile Money', 'Airtel Money'].map(m => (
                <button key={m} type="button" onClick={() => setMethod(m)} style={{
                  height: 34, padding: '0 14px', borderRadius: 999, border: 0, cursor: 'pointer', fontSize: 13, fontWeight: 650,
                  background: method === m ? t.ink : t.surface, color: method === m ? t.inkText : t.muted,
                  boxShadow: method === m ? 'none' : `inset 0 0 0 1px ${t.line}`,
                }}>{m}</button>
              ))}
            </div>
          </Field>
          <Field t={t} label={`Montant (FCFA)`}>
            <input style={inputStyle(t)} defaultValue={bal} inputMode="numeric" />
          </Field>
          <div style={{ display: 'flex', gap: 10, padding: '13px 15px', borderRadius: 12, background: 'rgba(217,119,6,.1)', color: '#d97706', fontSize: 13.5, marginBottom: 18 }}>
            <AlertCircle size={18} style={{ flex: 'none', marginTop: 1 }} />
            <span style={{ color: t.text }}>Le paiement en ligne n’est pas encore disponible : l’intégration {method} n’est pas active. Aucune transaction n’est enregistrée.</span>
          </div>
          <Btn t={t} disabled style={{ width: '100%' }} onClick={() => toast('Paiement indisponible pour le moment.')}>Payer</Btn>
        </Card>
      </div>
    </div>
  );
}

/* ============================================================
   MESSAGERIE
============================================================ */
function Messages() {
  const { t, convs, setConvs } = useApp();
  const [active, setActive] = useState('c1');
  const [text, setText] = useState('');
  const conv = convs[active];
  const send = e => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    setConvs({ ...convs, [active]: { ...conv, msgs: [...conv.msgs, { me: true, t: v }] } });
    setText('');
  };
  return (
    <div>
      <PageHead t={t} title="Messagerie" subtitle="Échangez avec les interlocuteurs autorisés : agents affectés et support." />
      <div style={{ display: 'grid', gridTemplateColumns: '290px minmax(0, 1fr)', background: t.surface, border: `1px solid ${t.line}`, borderRadius: 20, overflow: 'hidden', minHeight: 560 }}>
        <div style={{ borderRight: `1px solid ${t.line}`, padding: 12, background: t.surface2 }}>
          {Object.entries(convs).map(([k, c]) => (
            <button key={k} onClick={() => setActive(k)} style={{
              display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: 11, borderRadius: 12, border: 0, cursor: 'pointer',
              textAlign: 'left', background: active === k ? t.surface : 'transparent', color: t.text,
              boxShadow: active === k ? `0 1px 2px rgba(0,0,0,.05)` : 'none', marginBottom: 4,
            }}>
              <span style={{ width: 40, height: 40, borderRadius: 12, background: SIDE.bg, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 12.5, flex: 'none' }}>{initials(c.name)}</span>
              <span style={{ minWidth: 0 }}>
                <b style={{ display: 'block', fontWeight: 650, fontSize: 14 }}>{c.name}</b>
                <span style={{ fontSize: 12.5, color: t.muted }}>{c.role}</span>
              </span>
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '18px 22px', borderBottom: `1px solid ${t.line}`, display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 40, height: 40, borderRadius: 12, background: SIDE.bg, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 12.5 }}>{initials(conv.name)}</span>
            <div><b style={{ color: t.text }}>{conv.name}</b><div style={{ fontSize: 12.5, color: t.muted }}>{conv.role}</div></div>
          </div>
          <div style={{ flex: 1, padding: 22, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', maxHeight: 420 }}>
            {conv.msgs.map((m, i) => (
              <div key={i} style={{
                alignSelf: m.me ? 'flex-end' : 'flex-start', maxWidth: '70%', padding: '11px 15px', fontSize: 14,
                borderRadius: 16, borderBottomRightRadius: m.me ? 6 : 16, borderBottomLeftRadius: m.me ? 16 : 6,
                background: m.me ? t.ink : t.surface2, color: m.me ? t.inkText : t.text,
                boxShadow: m.me ? 'none' : `inset 0 0 0 1px ${t.line}`,
              }}>{m.t}</div>
            ))}
          </div>
          <form onSubmit={send} style={{ display: 'flex', gap: 10, padding: '14px 18px', borderTop: `1px solid ${t.line}`, alignItems: 'center' }}>
            <input value={text} onChange={e => setText(e.target.value)} placeholder="Écrire un message…" style={{ ...inputStyle(t), height: 44, borderRadius: 12, flex: 1, minWidth: 0 }} />
            <Btn t={t} small type="submit"><Send size={14} /> Envoyer</Btn>
          </form>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   RÉCLAMATIONS
============================================================ */
function Claims() {
  const { t, claims, setClaims, requests, toast } = useApp();
  const [form, setForm] = useState({ req: requests[0] ? requests[0].id : '', subject: '', desc: '' });
  const [errors, setErrors] = useState({});
  const submit = e => {
    e.preventDefault();
    const er = {};
    if (form.subject.trim().length < 4) er.subject = 'Indiquez un objet clair.';
    if (form.desc.trim().length < 30) er.desc = 'Décrivez le problème en 30 caractères au minimum.';
    setErrors(er);
    if (Object.keys(er).length) return;
    setClaims([{ id: `REC-${String(13 + claims.length).padStart(3, '0')}`, subject: form.subject, req: form.req, status: 'En cours de traitement', date: 'aujourd’hui', reply: 'Votre réclamation a bien été reçue. Un conseiller vous répond sous 48 heures.' }, ...claims]);
    setForm({ ...form, subject: '', desc: '' });
    toast('Réclamation envoyée.');
  };
  return (
    <div>
      <PageHead t={t} title="Réclamations" subtitle="Signalez un problème sur une intervention. Nous répondons sous 48 heures." />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(300px, 1fr)', gap: 20 }}>
        <Card t={t}>
          <SectionTitle t={t}>Nouvelle réclamation</SectionTitle>
          <form onSubmit={submit} noValidate>
            <Field t={t} label="Demande concernée">
              <select style={inputStyle(t)} value={form.req} onChange={e => setForm({ ...form, req: e.target.value })}>
                {requests.map(r => <option key={r.id} value={r.id}>{r.id} — {r.service}</option>)}
              </select>
            </Field>
            <Field t={t} label="Objet" error={errors.subject}>
              <input style={inputStyle(t)} value={form.subject} placeholder="Ex. : retard d’intervention" onChange={e => setForm({ ...form, subject: e.target.value })} />
            </Field>
            <Field t={t} label="Description" error={errors.desc}>
              <textarea style={{ ...inputStyle(t), minHeight: 120, resize: 'vertical' }} value={form.desc} placeholder="Décrivez le problème (30 caractères minimum)" onChange={e => setForm({ ...form, desc: e.target.value })} />
            </Field>
            <Btn t={t} type="submit"><Flag size={16} /> Envoyer la réclamation</Btn>
          </form>
        </Card>
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          {claims.map(c => (
            <Card key={c.id} t={t}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
                <div>
                  <b style={{ color: t.text }}>{c.subject}</b>
                  <div style={{ fontSize: 12.5, color: t.faint, marginTop: 2 }}>{c.id} · {c.req} · {c.date}</div>
                </div>
                <span style={{ height: 24, padding: '0 10px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 650, background: c.status === 'Résolue' ? STATUS_META.done.bg : STATUS_META.run.bg, color: c.status === 'Résolue' ? STATUS_META.done.fg : STATUS_META.run.fg, whiteSpace: 'nowrap' }}>{c.status}</span>
              </div>
              <div style={{ fontSize: 13.5, color: t.muted, background: t.surface2, borderRadius: 12, padding: '12px 14px' }}>{c.reply}</div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   HISTORIQUE
============================================================ */
function HistoryPage() {
  const { t, requests } = useApp();
  const done = requests.filter(r => statusOf(r) === 'done');
  return (
    <div>
      <PageHead t={t} title="Historique" subtitle="Vos interventions clôturées." />
      <RequestTable rows={done} />
      {done.length === 0 && <div style={{ color: t.muted, padding: 20 }}>Aucune intervention clôturée.</div>}
    </div>
  );
}

/* ============================================================
   MON PROFIL (téléphone fixe)
============================================================ */
function Profile() {
  const { t, user, setUser, toast } = useApp();
  const [form, setForm] = useState({ first: user.first, last: user.last, address: user.address, email: user.email });
  const [errors, setErrors] = useState({});
  const save = e => {
    e.preventDefault();
    const er = {};
    if (!form.first.trim()) er.first = 'Le prénom est obligatoire.';
    if (!form.last.trim()) er.last = 'Le nom est obligatoire.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) er.email = 'Adresse e-mail invalide.';
    setErrors(er);
    if (Object.keys(er).length) return;
    setUser({ ...user, ...form });
    toast('Profil enregistré.');
  };
  const badge = (label, ok) => (
    <span style={{ height: 24, padding: '0 10px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 650, background: ok ? STATUS_META.done.bg : STATUS_META.wait.bg, color: ok ? STATUS_META.done.fg : STATUS_META.wait.fg }}>{label}</span>
  );
  return (
    <div>
      <PageHead t={t} title="Mon profil" subtitle="Vos informations personnelles et vos justificatifs." />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(300px, 1fr)', gap: 20 }}>
        <Card t={t}>
          <SectionTitle t={t}>Informations personnelles</SectionTitle>
          <form onSubmit={save} noValidate>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0 18px' }}>
              <Field t={t} label="Prénom" error={errors.first}><input style={inputStyle(t)} value={form.first} onChange={e => setForm({ ...form, first: e.target.value })} /></Field>
              <Field t={t} label="Nom" error={errors.last}><input style={inputStyle(t)} value={form.last} onChange={e => setForm({ ...form, last: e.target.value })} /></Field>
            </div>
            <Field t={t} label="Adresse"><input style={inputStyle(t)} value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></Field>
            <Field t={t} label="Adresse e-mail" error={errors.email}><input style={inputStyle(t)} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
            <Field t={t} label="Téléphone">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '11px 13px', borderRadius: 10, background: t.surface2, border: `1px solid ${t.line}`, fontWeight: 650, color: t.text, letterSpacing: '0.3px' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Phone size={16} color={t.muted} /> 06 980 64 68</span>
                {badge('Vérifié', true)}
              </div>
              <span style={{ fontSize: 12.5, color: t.faint }}>Numéro principal, non modifiable depuis cet espace.</span>
            </Field>
            <Btn t={t} type="submit"><Check size={16} /> Enregistrer</Btn>
          </form>
        </Card>
        <div style={{ display: 'grid', gap: 20, alignContent: 'start' }}>
          <Card t={t}>
            <SectionTitle t={t}>Vérifications</SectionTitle>
            {[['Téléphone', '06 980 64 68', true], ['E-mail', form.email, false]].map(([k, v, ok]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '14px 0', borderBottom: `1px solid ${t.line}` }}>
                <div><b style={{ color: t.text }}>{k}</b><div style={{ fontSize: 12.5, color: t.muted }}>{v}</div></div>
                {badge(ok ? 'Vérifié' : 'À vérifier', ok)}
              </div>
            ))}
          </Card>
          <Card t={t}>
            <SectionTitle t={t}>Justificatifs</SectionTitle>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 0', borderBottom: `1px solid ${t.line}` }}>
              <div><b style={{ color: t.text }}>Pièce d’identité</b><div style={{ fontSize: 12.5, color: t.muted }}>Validée</div></div>
              <ShieldCheck size={20} color={t.muted} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 0' }}>
              <div><b style={{ color: t.text }}>Adresse de domicile</b><div style={{ fontSize: 12.5, color: t.muted }}>En attente</div></div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 34, padding: '0 12px', borderRadius: 10, border: `1px dashed ${t.line}`, color: t.muted, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                <Paperclip size={14} /> Ajouter<input type="file" style={{ display: 'none' }} />
              </label>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   PARAMÈTRES
============================================================ */
function SettingsPage() {
  const { t, theme, setTheme, settings, setSettings, toast } = useApp();
  const Toggle = ({ k, label, desc }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '15px 0', borderBottom: `1px solid ${t.line}` }}>
      <div><b style={{ color: t.text }}>{label}</b><div style={{ fontSize: 12.5, color: t.muted }}>{desc}</div></div>
      <button aria-label={label} onClick={() => setSettings({ ...settings, [k]: !settings[k] })} style={{
        position: 'relative', width: 42, height: 24, borderRadius: 999, border: 0, cursor: 'pointer', flex: 'none',
        background: settings[k] ? t.ink : t.line,
      }}>
        <span style={{ position: 'absolute', top: 3, left: settings[k] ? 21 : 3, width: 18, height: 18, borderRadius: 99, background: '#fff', transition: 'left .2s', boxShadow: '0 1px 3px rgba(0,0,0,.25)' }} />
      </button>
    </div>
  );
  return (
    <div>
      <PageHead t={t} title="Paramètres" subtitle="Apparence, notifications et confidentialité." />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20 }}>
        <Card t={t}>
          <SectionTitle t={t}>Apparence</SectionTitle>
          <div style={{ display: 'inline-flex', padding: 3, borderRadius: 12, background: t.surface2, border: `1px solid ${t.line}`, gap: 3 }}>
            {[['light', 'Clair', Sun], ['dark', 'Sombre', Moon]].map(([v, l, I]) => (
              <button key={v} onClick={() => setTheme(v)} style={{
                height: 36, padding: '0 14px', borderRadius: 9, border: 0, cursor: 'pointer', fontWeight: 650,
                display: 'flex', alignItems: 'center', gap: 8,
                background: theme === v ? t.surface : 'transparent', color: theme === v ? t.text : t.muted,
                boxShadow: theme === v ? '0 1px 2px rgba(0,0,0,.08)' : 'none',
              }}><I size={15} /> {l}</button>
            ))}
          </div>
          <div style={{ marginTop: 22 }}>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 650, color: t.muted, marginBottom: 8 }}>Devise</label>
            <select style={inputStyle(t)} value={settings.devise} onChange={e => setSettings({ ...settings, devise: e.target.value })}><option>FCFA</option></select>
          </div>
        </Card>
        <Card t={t}>
          <SectionTitle t={t}>Notifications et confidentialité</SectionTitle>
          <Toggle k="notifs" label="Notifications dans l’espace" desc="Statut des demandes et messages" />
          <Toggle k="sms" label="Alertes par SMS" desc="Affectation de l’agent et paiements" />
          <Toggle k="privacy" label="Partage limité des données" desc="Seuls les agents affectés voient vos coordonnées" />
          <Btn t={t} variant="ghost" style={{ marginTop: 18 }} onClick={() => toast('Préférences enregistrées.')}>Enregistrer</Btn>
        </Card>
      </div>
    </div>
  );
}

/* ============================================================
   APPLICATION
============================================================ */
const PAGES = {
  dashboard: Dashboard, new: NewRequest, requests: Requests, request: RequestDetail,
  missions: Missions, payments: Payments, messages: Messages, claims: Claims,
  history: HistoryPage, profile: Profile, settings: SettingsPage,
};

export default function EspaceClientAllBusiness() {
  const [theme, setTheme] = useState('light');
  const t = theme === 'dark' ? DARK : LIGHT;
  const [page, setPage] = useState('dashboard');
  const [sel, setSel] = useState(null);
  const [filter, setFilter] = useState('all');
  const [collapsed, setCollapsed] = useState(false);
  const [requests, setRequests] = useState(INIT_REQUESTS);
  const [payments] = useState(INIT_PAYMENTS);
  const [convs, setConvs] = useState(INIT_CONVS);
  const [claims, setClaims] = useState(INIT_CLAIMS);
  const [notifs, setNotifs] = useState(INIT_NOTIFS);
  const [user, setUser] = useState({ first: 'Marc', last: 'Daïce', address: 'Moungali, Brazzaville', email: 'marc.daice@exemple.cg', phone: '06 980 64 68' });
  const [settings, setSettings] = useState({ notifs: true, sms: false, privacy: true, devise: 'FCFA' });
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);

  useEffect(() => {
    if (!toastMsg) return undefined;
    const id = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(id);
  }, [toastMsg]);

  const go = (p, opts = {}) => {
    setPage(p);
    setSel(opts.sel ?? null);
    setNotifOpen(false);
    setMenuOpen(false);
  };

  const ctx = {
    t, theme, dark: theme === 'dark', setTheme, page, go, sel, filter, setFilter, collapsed, setCollapsed,
    requests, setRequests, payments, convs, setConvs, claims, setClaims, notifs, setNotifs,
    user, setUser, settings, setSettings, notifOpen, setNotifOpen, menuOpen, setMenuOpen,
    toast: setToastMsg, logout: () => { setMenuOpen(false); setToastMsg('Session fermée sur cet appareil.'); },
  };

  const Page = PAGES[page] || Dashboard;
  return (
    <AppCtx.Provider value={ctx}>
      <div style={{ minHeight: '100vh', background: t.bg, color: t.text, fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', display: 'flex', fontSize: 14, lineHeight: 1.55, transition: 'background .25s, color .25s' }}
        onClick={e => { if (!e.target.closest('[data-pop]')) { setNotifOpen(false); setMenuOpen(false); } }}>
        <Sidebar />
        <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <Topbar />
          <div style={{ padding: '8px 40px 80px', maxWidth: 1300, width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
            <Page />
          </div>
        </main>
        <Toast t={t} msg={toastMsg} />
      </div>
    </AppCtx.Provider>
  );
}
