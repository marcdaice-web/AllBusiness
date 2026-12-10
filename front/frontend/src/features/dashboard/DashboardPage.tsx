import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { requestsApi, dashboardApi, type RequestItem, type OperationalDashboard } from '../../api/endpoints';
import { formatDateTime } from '../../common/format';
import { AreaChart, Area, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { ArrowDownRight, ArrowUpRight, ArrowRight, PlusCircle, ListChecks, MapPin, Receipt, Wallet, TrendingUp, ShieldCheck, Megaphone, ScrollText, Users, FileText, ClipboardList, FilePlus2 } from 'lucide-react';
import { ClientDashboard, ProviderDashboard, VendeurDashboard } from './RoleDashboards';
import { AdminDashboard } from './AdminDashboard';
import './dashboard.css';

const money = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} FCFA`;

const statusLabel = (status: string) => {
  if (status === 'done' || status === 'closed') return { label: 'Terminée', bg: 'rgba(5,150,105,.12)', fg: '#10b981' };
  if (status === 'in_review' || status === 'assigned' || status === 'in_progress') return { label: 'En cours', bg: 'rgba(37,99,235,.12)', fg: '#3b82f6' };
  if (status === 'submitted' || status === 'pending') return { label: 'En attente', bg: 'rgba(217,119,6,.13)', fg: '#d97706' };
  return { label: status, bg: 'rgba(100,116,139,.12)', fg: '#64748b' };
};

/**
 * Aiguillage : chaque acteur dispose de SON tableau de bord.
 * Client particulier / entreprise, prestataire et vendeur ont une vue dédiée ;
 * les acteurs internes conservent le tableau de bord d'exploitation.
 */
export function DashboardPage() {
  const { roles } = useAuth();
  const location = useLocation();
  const inAgentSpace = location.pathname.startsWith('/espace-agent');
  // Le client particulier possède son propre espace (interface dédiée).
  if (roles.length === 1 && roles[0] === 'client') {
    return <Navigate to="/espace-client/tableau-de-bord" replace />;
  }
  // Le client entreprise possède son propre espace (interface dédiée).
  if (roles.length === 1 && roles[0] === 'client_company') {
    return <Navigate to="/espace-entreprise/tableau-de-bord" replace />;
  }
  // L'agent du centre d'appel dispose de son propre espace visuel.
  if (roles.includes('agent_call') && !inAgentSpace && !roles.includes('admin') && !roles.includes('ops_manager')) {
    return <Navigate to="/espace-agent/tableau-de-bord" replace />;
  }
  // Le responsable des opérations dispose de son propre espace visuel.
  if (roles.includes('ops_manager') && !location.pathname.startsWith('/espace-operations') && !roles.includes('admin')) {
    return <Navigate to="/espace-operations/tableau-de-bord" replace />;
  }
  // Le responsable financier ne dispose QUE de son espace dédié : aucune
  // seconde interface de tableau de bord ni de navigation amoindrie.
  if (
    roles.includes('finance_validator') &&
    !location.pathname.startsWith('/espace-finance') &&
    !roles.includes('admin') &&
    !roles.includes('ops_manager') &&
    !roles.includes('provider') &&
    !roles.includes('vendeur') &&
    !roles.includes('client')
  ) {
    return <Navigate to="/espace-finance/tableau-de-bord" replace />;
  }
  if (roles.includes('admin') && !roles.includes('provider') && !roles.includes('vendeur')) return <AdminDashboard />;
  if (roles.includes('provider')) return <ProviderDashboard />;
  if (roles.includes('vendeur')) return <VendeurDashboard />;
  if (roles.includes('client') || roles.includes('client_company')) return <ClientDashboard />;
  return <InternalDashboard />;
}

function InternalDashboard() {
  const { user, permissions, roles } = useAuth();
  const spaceLabel = roles.includes('admin')
    ? 'Administration'
    : roles.includes('ops_manager')
      ? 'Responsable des opérations'
      : roles.includes('finance_validator')
        ? 'Responsable financier'
        : roles.includes('agent_call')
          ? 'Centre d’appels'
          : 'Espace client';
  const navigate = useNavigate();
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [dash, setDash] = useState<OperationalDashboard | null>(null);
  const [donutData, setDonutData] = useState<any[]>([]);
  const [trend, setTrend] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [r, d] = await Promise.all([
          requestsApi.list({ page: 1, pageSize: 10 }).catch(() => ({ items: [], total: 0 })),
          dashboardApi.operational().catch(() => null),
        ]);
        if (cancelled) return;
        const list = Array.isArray(r) ? r : (r as any).items ?? [];
        setRequests(list);
        setDash(d as OperationalDashboard | null);
        const total = list.length;
        const done = list.filter((x: any) => x.status === 'done' || x.status === 'closed').length;
        const run = list.filter((x: any) => x.status === 'in_review' || x.status === 'assigned' || x.status === 'in_progress').length;
        const wait = list.filter((x: any) => x.status === 'submitted' || x.status === 'pending').length;
        setDonutData([
          { name: 'Terminées', value: done, color: '#10b981' },
          { name: 'En cours', value: run, color: '#2563eb' },
          { name: 'En attente', value: wait, color: '#f59e0b' },
        ]);
        setTrend([
          { name: 'S1', v: Math.max(1, total - 2) },
          { name: 'S2', v: Math.max(2, total - 1) },
          { name: 'S3', v: total },
          { name: 'S4', v: Math.max(1, run + 1) },
          { name: 'S5', v: run },
        ]);
      } catch { /* ignore */ }
      finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const total = requests.length;
  const done = requests.filter((r: any) => r.status === 'done' || r.status === 'closed').length;
  const run = requests.filter((r: any) => r.status === 'in_review' || r.status === 'assigned' || r.status === 'in_progress').length;
  const wait = requests.filter((r: any) => r.status === 'submitted' || r.status === 'pending').length;

  const isAdmin = roles.includes('admin');

  const quick = useMemo(() => {
    // L'administrateur principal n'exécute pas d'opérations client : ses raccourcis
    // sont exclusivement ceux de l'administration et de la supervision des modules.
    if (isAdmin) {
      return [
        { id: 'simulations', label: 'Scénarios de simulation', hint: 'Suivi temps réel des 5 parcours', path: '/simulations', icon: ListChecks },
        { id: 'kyc', label: 'Vérification KYC', hint: 'Dossiers à contrôler', path: '/kyc', icon: ShieldCheck },
        { id: 'publications', label: 'Publications à valider', hint: 'Annonces vendeurs', path: '/publications', icon: Megaphone },
        { id: 'publicites', label: 'Publicités', hint: 'Espaces sponsorisés', path: '/publicites', icon: Receipt },
        { id: 'audit', label: "Journaux d'activité", hint: 'Traçabilité', path: '/audit', icon: ScrollText },
        { id: 'users', label: 'Comptes internes & rôles', hint: 'Habilitations', path: '/utilisateur', icon: Users },
      ];
    }
    const items = [
      { id: 'requests', label: 'Mes demandes', hint: 'Suivre mes dossiers', path: '/demandes', icon: FileText },
      { id: 'missions', label: 'Suivi des missions', hint: `${run} en cours`, path: '/missions', icon: ClipboardList },
    ];
    if (permissions.includes('request.create')) {
      items.unshift({ id: 'new', label: 'Nouvelle demande', hint: 'Déposer un besoin', path: '/demandes', icon: PlusCircle });
    }
    if (permissions.includes('mission.create_order') || permissions.includes('request.create') || permissions.includes('dashboard.operational')) {
      items.push({ id: 'new-order', label: 'Nouvel ordre de mission', hint: 'Créer une mission', path: '/missions', icon: FilePlus2 });
    }
    if (permissions.includes('payment.register')) {
      items.push({ id: 'new-payment', label: 'Nouveau paiement', hint: 'Enregistrer un encaissement', path: '/paiements', icon: Receipt });
    }
    if (permissions.includes('payout.prepare') || permissions.includes('payment.view_all')) {
      items.push({ id: 'payouts', label: 'Reversements', hint: 'Préparer / valider', path: '/reversements', icon: Wallet });
    }
    return items;
  }, [isAdmin, permissions, run]);

  const banner = (
    <section
      style={{
        position: 'relative', overflow: 'hidden', borderRadius: 18, padding: '22px 28px', marginBottom: 24,
        background: 'linear-gradient(120deg, #1e3a8a 0%, #2563eb 60%, #3b82f6 100%)',
        color: '#f4f7fc', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        gap: 18, flexWrap: 'wrap', boxShadow: '0 18px 40px -24px rgba(30,58,138,.9)',
      }}
    >
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'repeating-linear-gradient(90deg, transparent 0 70px, rgba(255,255,255,.03) 70px 71px)' }} />
      <div style={{ position: 'absolute', right: -90, top: -120, width: 280, height: 280, borderRadius: 999, background: 'radial-gradient(circle, rgba(191,219,254,.28) 0%, transparent 70%)', pointerEvents: 'none' }} />
      <div style={{ position: 'relative' }}>
        <div style={{ fontSize: 10.5, letterSpacing: '0.22em', textTransform: 'uppercase', color: '#bfdbfe', fontWeight: 700 }}>{spaceLabel}</div>
        <h1 style={{ margin: '6px 0 0', fontSize: 24, fontWeight: 740, color: '#fff', letterSpacing: '-0.02em' }}>Bonjour, {user?.firstName || 'client'}</h1>
        <p style={{ margin: '6px 0 0', color: '#dbeafe', fontSize: 13.5 }}>
          {run} intervention{run > 1 ? 's' : ''} en cours · {total} demande{total > 1 ? 's' : ''} au total
        </p>
      </div>
      <div style={{ position: 'relative', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {!isAdmin && permissions.includes('request.create') ? (
          <button onClick={() => navigate('/demandes')} style={{ height: 38, padding: '0 16px', borderRadius: 12, border: 0, background: '#1d4ed8', color: '#fff', fontWeight: 650, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
            <PlusCircle size={16} /> Nouvelle demande
          </button>
        ) : null}
        {!isAdmin && permissions.includes('payment.register') ? (
          <button onClick={() => navigate('/paiements')} style={{ height: 38, padding: '0 16px', borderRadius: 12, border: '1px solid rgba(191,219,254,.9)', background: 'rgba(255,255,255,0.16)', color: '#ffffff', fontWeight: 650, cursor: 'pointer', fontSize: 13.5 }}>
            Régler un solde
          </button>
        ) : null}
      </div>
    </section>
  );

  const kpis = (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 16, marginBottom: 24 }}>
      {[
        { label: 'Demandes', value: total, hint: 'Au total', trend: '+12%', up: true, icon: ListChecks, color: '#2563eb', path: '/demandes' },
        { label: 'En cours', value: run, hint: 'Interventions actives', trend: '+5%', up: true, icon: MapPin, color: '#0ea5e9', path: '/missions' },
        { label: 'Terminées', value: done, hint: 'Clôturées', trend: '-3%', up: false, icon: Receipt, color: '#10b981', path: '/missions' },
        { label: 'En attente', value: wait, hint: 'À traiter', trend: wait > 0 ? '+8%' : '0%', up: wait > 0, icon: PlusCircle, color: '#f59e0b', path: '/demandes' },
        ...(permissions.includes('dashboard.financial') || permissions.includes('finance.balances') || permissions.includes('ad.view_all') ? [
          { label: 'Volume', value: dash?.requestsByStatus['submitted'] ?? 0, hint: 'Demandes', trend: '+3%', up: true, icon: ListChecks, color: '#8b5cf6' },
          { label: 'Com. nettes', value: 0, hint: 'Calculé côté serveur', trend: '+2%', up: true, icon: TrendingUp, color: '#ec4899' },
        ] : []),
      ].map((k) => {
        const isUp = k.up;
        return (
          <div key={k.label} onClick={() => k.path && navigate(k.path)} style={{
            background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 18, padding: '18px 20px',
            boxShadow: '0 1px 2px rgba(13,20,36,.03)', display: 'flex', flexDirection: 'column', gap: 12,
            cursor: k.path ? 'pointer' : 'default', transition: 'transform .15s, box-shadow .15s',
          }}
            onMouseEnter={(e) => { if (k.path) { (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)'; (e.currentTarget as HTMLElement).style.boxShadow = '0 8px 24px rgba(30,58,138,.12)'; } }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.transform = ''; (e.currentTarget as HTMLElement).style.boxShadow = '0 1px 2px rgba(13,20,36,.03)'; }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 600 }}>{k.label}</div>
                <div style={{ fontSize: 26, fontWeight: 780, letterSpacing: '-0.04em', color: 'var(--text)', lineHeight: 1, marginTop: 6 }}>{k.value}</div>
              </div>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 8px', borderRadius: 999, background: isUp ? 'rgba(16,185,129,.12)' : 'rgba(239,68,68,.12)', color: isUp ? '#059669' : '#dc2626', fontSize: 11.5, fontWeight: 700 }}>
                {isUp ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />} {k.trend}
              </span>
            </div>
            <div style={{ height: 32 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={[{ i: 0, v: 0 }, { i: 1, v: 0 }, { i: 2, v: k.value }]} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id={`g-${k.label.replace(/\W/g, '')}`} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor={k.color} stopOpacity={0.22} />
                      <stop offset="100%" stopColor={k.color} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <Area type="monotone" dataKey="v" stroke={k.color} strokeWidth={2} fill={`url(#g-${k.label.replace(/\W/g, '')})`} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{k.hint}</div>
          </div>
        );
      })}
    </div>
  );

  const quickCards = quick.map((q) => {
    const Icon = q.icon;
    return (
      <button key={q.id} onClick={() => navigate(q.path)} style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', textAlign: 'left', cursor: 'pointer',
        background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, color: 'var(--text)',
      }}>
        <span style={{ width: 38, height: 38, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--cl-primary-soft, #e8effc)', color: 'var(--cl-primary, #1d4ed8)', flex: 'none' }}>
          <Icon size={18} />
        </span>
        <span style={{ minWidth: 0 }}>
          <b style={{ display: 'block', fontSize: 14, fontWeight: 650 }}>{q.label}</b>
          <small style={{ color: 'var(--muted)', fontSize: 12 }}>{q.hint}</small>
        </span>
        <ArrowRight size={16} style={{ marginLeft: 'auto', color: 'var(--muted)', flex: 'none' }} />
      </button>
    );
  });

  return (
    <div style={{ padding: '4px 0 40px' }}>
      {banner}
      {kpis}
      <section style={{ marginBottom: 24 }}>
        <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 650, color: 'var(--text)' }}>Accès rapide</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
          {quickCards}
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', gap: 16, alignItems: 'start', marginBottom: 24 }}>
        <section style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 18, overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px' }}>
            <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 650, color: 'var(--text)' }}>Répartition des demandes</h2>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>Total {total}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 240px) 1fr', gap: 16, alignItems: 'center', padding: '0 20px 18px' }}>
            <div style={{ position: 'relative', width: 200, height: 200, margin: '0 auto' }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData.some((d: any) => d.value) ? (donutData as any) : [{ name: 'vide', value: 1, color: '#e6e9f1' }]}
                    dataKey="value"
                    innerRadius={68}
                    outerRadius={88}
                    paddingAngle={donutData.filter((d: any) => d.value).length > 1 ? 4 : 0}
                    stroke="none"
                    startAngle={90}
                    endAngle={-270}
                    isAnimationActive={false}
                  >
                    {(donutData.some((d: any) => d.value) ? donutData : [{ color: '#e6e9f1' }]).map((d: any, i: number) => (
                      <Cell key={i} fill={d.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-0.04em', color: 'var(--text)' }}>{total}</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>demandes</div>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {donutData.map((d: any) => (
                <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, border: '1px solid var(--line)', background: 'var(--surface2)' }}>
                  <span style={{ width: 9, height: 9, borderRadius: 99, background: d.color }} />
                  <span style={{ fontSize: 13, color: 'var(--text)' }}>{d.name}</span>
                  <span style={{ marginLeft: 'auto', fontWeight: 700, color: 'var(--text)' }}>{d.value}</span>
                </div>
              ))}
              {dash?.missionsByStatus && Object.entries(dash.missionsByStatus).map(([status, count]) => (
                <div key={status} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, border: '1px solid var(--line)' }}>
                  <span style={{ width: 9, height: 9, borderRadius: 99, background: status === 'completed' ? '#10b981' : status === 'in_progress' || status === 'accepted' || status === 'in_review' || status === 'assigned' ? '#3b82f6' : '#f59e0b' }} />
                  <span style={{ fontSize: 13, color: 'var(--text)' }}>{status}</span>
                  <span style={{ marginLeft: 'auto', fontWeight: 700, color: 'var(--text)' }}>{count}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 18, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px' }}>
            <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 650, color: 'var(--text)' }}>Évolution</h2>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>Activité sur 5 périodes</p>
          </div>
          <div style={{ height: 220, padding: '0 12px 12px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="g-evol" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="v" stroke="#2563eb" strokeWidth={2.2} fill="url(#g-evol)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 650, color: 'var(--text)' }}>Dernières demandes</h2>
          <button onClick={() => navigate('/demandes')} style={{ background: 'none', border: 0, color: 'var(--muted)', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>Toutes les demandes</button>
        </div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 20, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {['Référence', 'Service', 'Agent', 'Date', 'Montant', 'Statut'].map((h) => (
                  <th key={h} style={{
                    textAlign: 'left', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.09em',
                    color: 'var(--accent)', padding: '14px 20px', background: 'var(--primary-soft)',
                    borderBottom: '1px solid var(--line)', fontWeight: 700, whiteSpace: 'nowrap',
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {requests.length === 0 ? (
                <tr style={{ borderBottom: '1px solid var(--line)' }}>
                  <td colSpan={6} style={{ padding: '15px 20px', textAlign: 'center', color: 'var(--muted)' }}>Aucune demande.</td>
                </tr>
              ) : null}
              {requests.slice(0, 5).map((r: any) => {
                const st = statusLabel(r.status);
                return (
                  <tr key={r.publicId || r.id} onClick={() => navigate(`/demandes/${r.publicId || r.id}`)} style={{ cursor: 'pointer' }}>
                    <td style={{ padding: '15px 20px', borderBottom: '1px solid var(--line)', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--text)' }}>{r.publicId || r.id}</td>
                    <td style={{ padding: '15px 20px', borderBottom: '1px solid var(--line)', color: 'var(--text)' }}>{r.title || r.service || '—'}</td>
                    <td style={{ padding: '15px 20px', borderBottom: '1px solid var(--line)', color: 'var(--muted)' }}>{r.assignedTo?.name || 'En attente'}</td>
                    <td style={{ padding: '15px 20px', borderBottom: '1px solid var(--line)', color: 'var(--muted)' }}>{r.createdAt ? formatDateTime(r.createdAt).split(' ')[0] : '—'}</td>
                    <td style={{ padding: '15px 20px', borderBottom: '1px solid var(--line)', fontVariantNumeric: 'tabular-nums', color: 'var(--text)' }}>{r.amount ? money(Number(r.amount)) : '—'}</td>
                    <td style={{ padding: '15px 20px', borderBottom: '1px solid var(--line)' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, height: 26, padding: '0 11px', borderRadius: 999, background: st.bg, color: st.fg, fontSize: 12.5, fontWeight: 650 }}>
                        <span style={{ width: 6, height: 6, borderRadius: 99, background: st.fg }} />
                        {st.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
