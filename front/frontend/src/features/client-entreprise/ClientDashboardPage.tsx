// Tableau de bord du Client entreprise.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  FileText,
  PlusCircle,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../../auth/AuthContext';
import {
  missionsApi,
  paymentsApi,
  requestsApi,
  supportApi,
  type MissionDetail,
  type PaymentItem,
  type RequestItem,
  type SupportTicket,
} from '../../api/endpoints';
import {
  CAlert,
  CEmpty,
  CPanel,
  CSpinner,
  CStat,
  StatusBadge,
  displayName,
  formatDate,
  labelFor,
} from './client-ui';

const MISSION_ACTIVE = ['order_sent', 'accepted', 'deposit_pending', 'in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation'];
const MISSION_DONE = ['completed', 'closed'];
const PAYMENT_CONFIRMED = ['confirmed', 'reconciled'];
const DONUT_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ef4444'];

const STARTING = ['order_sent', 'accepted', 'deposit_pending'];
const RUNNING = ['in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation'];
const DONE = ['completed', 'closed'];
const CANCELLED = ['cancelled', 'refused'];

export function ClientDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [days, setDays] = useState<number>(1);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [req, mis, pay, ticketRes] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        missionsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        paymentsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        supportApi.tickets({ pageSize: 100 }).catch(() => null),
      ]);
      if (cancelled) return;
      setRequests(req ? (Array.isArray(req) ? req : req.items ?? []) : []);
      setMissions(mis ? (Array.isArray(mis) ? mis : mis.items ?? []) : []);
      setPayments(pay ? (Array.isArray(pay) ? pay : pay.items ?? []) : []);
      setTickets(ticketRes ? (Array.isArray(ticketRes) ? ticketRes : ticketRes.items ?? []) : []);
      setError('');
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const hour = new Date().getHours();
  const greeting = hour < 18 ? 'Bonjour' : 'Bonsoir';
  const fullName =
    user?.businessName?.trim() || `${user?.firstName?.trim() ?? ''} ${user?.lastName?.trim() ?? ''}`.trim() || displayName(user);

  const stats = useMemo(() => {
    const submitted = requests.length;
    const waiting = requests.filter((r) => r.status === 'submitted').length;
    const running = missions.filter((m) => MISSION_ACTIVE.includes(m.status)).length;
    const done = missions.filter((m) => MISSION_DONE.includes(m.status)).length;
    const openClaims = tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length;
    return { submitted, waiting, running, done, openClaims };
  }, [requests, missions, tickets]);

  const recent = requests.slice(0, 5);

  const recentActivity = useMemo(() => {
    const items = [
      ...requests.slice(0, 6).map((r) => ({
        kind: 'Demande',
        title: r.title,
        ref: r.reference || r.publicId,
        date: r.createdAt,
        status: r.status,
        to: `/espace-entreprise/demandes/${r.publicId}`,
      })),
      ...missions.slice(0, 6).map((m) => ({
        kind: 'Mission',
        title: m.title || 'Prestation',
        ref: m.publicId,
        date: m.createdAt,
        status: m.status,
        to: `/espace-entreprise/missions/${m.publicId}`,
      })),
    ];
    return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 7);
  }, [requests, missions]);

  const donut = useMemo(() => {
    const rows = [
      { name: 'En attente de démarrage', value: missions.filter((m) => STARTING.includes(m.status)).length },
      { name: 'En cours', value: missions.filter((m) => RUNNING.includes(m.status)).length },
      { name: 'Terminées', value: missions.filter((m) => DONE.includes(m.status)).length },
      { name: 'Annulées', value: missions.filter((m) => CANCELLED.includes(m.status)).length },
    ];
    return rows.map((row, index) => ({ ...row, color: DONUT_COLORS[index] })).filter((row) => row.value > 0);
  }, [missions]);

  const totalMissions = missions.length;

  const curve = useMemo(() => {
    const today = new Date();
    const data: { name: string; demandes: number; missions: number }[] = [];
    if (days === 1) {
      for (let h = 0; h < 24; h += 1) {
        const label = `${h}h`;
        const countFor = (rows: { createdAt?: string }[]) =>
          rows.filter((r) => {
            if (!r.createdAt) return false;
            const d = new Date(r.createdAt);
            return d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate() && d.getHours() === h;
          }).length;
        data.push({ name: label, demandes: countFor(requests), missions: countFor(missions) });
      }
    } else {
      for (let i = days - 1; i >= 0; i -= 1) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
        data.push({
          name: label,
          demandes: requests.filter((r) => (r.createdAt ?? '').slice(0, 10) === key).length,
          missions: missions.filter((m) => (m.createdAt ?? '').slice(0, 10) === key).length,
        });
      }
    }
    const half = Math.floor(data.length / 2) || 1;
    const previous = data.slice(0, half).reduce((sum, row) => sum + row.missions, 0);
    const current = data.slice(-half).reduce((sum, row) => sum + row.missions, 0);
    const trend = previous === 0 ? (current > 0 ? 100 : 0) : Math.round(((current - previous) / previous) * 100);
    return { data, trend, up: trend >= 0 };
  }, [requests, missions, days]);

  if (loading) return <CSpinner label="Préparation de votre tableau de bord…" />;

  return (
    <>
      <section className="cp-hero">
        <div className="cp-hero__body">
          <div className="cp-hero__eyebrow">Espace entreprise</div>
          <h1>{greeting}, {fullName}</h1>
          <p>
            {stats.running > 0
              ? `${stats.running} mission${stats.running > 1 ? 's' : ''} en cours · ${stats.waiting} demande${stats.waiting > 1 ? 's' : ''} en attente.`
              : 'Décrivez votre besoin : un agent qualifie votre demande et suit la mission de bout en bout.'}
          </p>
          <div className="cp-hero__chips">
            <span className="cp-hero__chip"><FileText size={13} /> Dossiers strictement privés</span>
            <span className="cp-hero__chip"><CheckCircle2 size={13} /> Reçus vérifiables</span>
          </div>
        </div>
        <div className="cp-hero__actions">
          <button type="button" className="cp-btn cp-btn--primary" onClick={() => navigate('/espace-entreprise/demandes?nouvelle=1')}>
            <PlusCircle size={16} /> Nouvelle demande
          </button>
        </div>
      </section>

      {error ? <CAlert kind="error">{error}</CAlert> : null}

      <div className="cp-stats" style={{ marginBottom: 20 }}>
        <CStat icon={FileText} label="Demandes entreprise" value={stats.submitted} foot="Tous vos dossiers" tag="Total" onClick={() => navigate('/espace-entreprise/demandes')} />
        <CStat icon={ClipboardList} label="Demandes en attente" value={stats.waiting} foot="En attente de traitement" tone="info" onClick={() => navigate('/espace-entreprise/demandes?statut=submitted')} />
        <CStat icon={CalendarCheck} label="Missions en cours" value={stats.running} foot="Interventions actives" tone="ok" onClick={() => navigate('/espace-entreprise/missions')} />
        <CStat icon={CheckCircle2} label="Missions terminées" value={stats.done} foot="Prestations clôturées" onClick={() => navigate('/espace-entreprise/missions?statut=completed')} />
      </div>

      <div className="cp-chart-row">
        <section className="cp-card cp-chart-card">
          <div className="cp-chart-card__head">
            <div>
              <h2>Répartition des missions</h2>
              <p>Portefeuille global, tous statuts confondus.</p>
            </div>
            <span className="cp-hint">{totalMissions} mission(s)</span>
          </div>
          <div className="cp-chart-card__body cp-chart-card__body--donut">
            <div className="cp-donut">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donut.length ? donut : [{ name: 'Aucune', value: 1, color: '#e6e9f1' }]}
                    dataKey="value"
                    innerRadius="68%"
                    outerRadius="90%"
                    paddingAngle={donut.length > 1 ? 3 : 0}
                    stroke="none"
                    startAngle={90}
                    endAngle={-270}
                    isAnimationActive={false}
                  >
                    {(donut.length ? donut : [{ color: '#e6e9f1' }]).map((entry, index) => (
                      <Cell key={index} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="cp-donut__center">
                <strong>{totalMissions}</strong>
                <span>missions</span>
              </div>
            </div>
            <div className="cp-legend">
              {donut.length === 0 ? (
                <div className="cp-hint">Aucune mission enregistrée.</div>
              ) : donut.map((item) => (
                <div key={item.name} className="cp-legend__row">
                  <span className="cp-legend__dot" style={{ background: item.color }} />
                  <span>{item.name}</span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="cp-card cp-chart-card">
          <div className="cp-chart-card__head">
            <div>
              <h2>Évolution des demandes et missions</h2>
              <p>Activité enregistrée sur la période sélectionnée.</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 650, color: curve.up ? 'var(--cp-ok)' : 'var(--cp-danger)' }}>
                {curve.up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                {curve.trend > 0 ? '+' : ''}{curve.trend} %
              </span>
              <select className="cp-select" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Période de consultation" style={{ width: 110 }}>
                <option value={1}>Aujourd'hui</option>
                <option value={7}>7 jours</option>
                <option value={10}>10 jours</option>
                <option value={30}>30 jours</option>
                <option value={90}>90 jours</option>
              </select>
            </div>
          </div>
          <div className="cp-chart-card__body">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={curve.data} margin={{ top: 12, right: 8, bottom: 0, left: -18 }}>
                <defs>
                  <linearGradient id="ent-missions" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="ent-requests" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.18)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={days > 30 ? Math.ceil(days / 8) : days > 7 ? 4 : 0} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={34} />
                <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                <Area type="monotone" dataKey="missions" name="Missions" stroke="#2563eb" strokeWidth={2.2} fill="url(#ent-missions)" isAnimationActive={false} />
                <Area type="monotone" dataKey="demandes" name="Demandes" stroke="#10b981" strokeWidth={2} fill="url(#ent-requests)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
            <div className="cp-chart-legend">
              <span><i style={{ background: '#2563eb' }} /> Missions</span>
              <span><i style={{ background: '#10b981' }} /> Demandes</span>
            </div>
          </div>
        </section>
      </div>

      <div className="cp-dash-two">
        <CPanel
          title="Mes demandes récentes"
          subtitle="Chaque dossier est suivi par un agent responsable."
          action={<button type="button" className="cp-link" onClick={() => navigate('/espace-entreprise/demandes')}>Tout voir <ArrowRight size={13} /></button>}
        >
          {recent.length === 0 ? (
            <CEmpty icon={FileText}>Aucune demande pour le moment. Commencez par décrire votre besoin.</CEmpty>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {recent.map((r) => (
                <button
                  key={r.publicId}
                  type="button"
                  onClick={() => navigate(`/espace-entreprise/demandes/${r.publicId}`)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', cursor: 'pointer',
                    padding: '11px 12px', borderRadius: 12, border: '1px solid var(--cp-line)',
                    background: 'var(--cp-surface)', color: 'var(--cp-ink)',
                  }}
                >
                  <span className="cp-quick__icon" style={{ width: 34, height: 34 }}><FileText size={15} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.2, fontWeight: 650, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</span>
                    <span style={{ display: 'block', fontSize: 11.4, color: 'var(--cp-muted)' }}>{r.reference || r.publicId} · {formatDate(r.createdAt)}</span>
                  </span>
                  <StatusBadge status={r.status} label={labelFor('request', r.status)} />
                </button>
              ))}
            </div>
          )}
        </CPanel>

        <CPanel title="Activités récentes" subtitle="Vos dernières demandes et missions, du plus récent au plus ancien." action={<button type="button" className="cp-link" onClick={() => navigate('/espace-entreprise/historique')}>Tout l'historique <ArrowRight size={13} /></button>}>
          {recentActivity.length === 0 ? (
            <CEmpty icon={FileText}>Aucune activité pour le moment. Commencez par décrire votre besoin.</CEmpty>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {recentActivity.map((a) => (
                <button
                  key={`${a.kind}-${a.ref}`}
                  type="button"
                  onClick={() => navigate(a.to)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', cursor: 'pointer',
                    padding: '10px 12px', borderRadius: 12, border: '1px solid var(--cp-line)',
                    background: 'var(--cp-surface)', color: 'var(--cp-ink)',
                  }}
                >
                  <span className="cp-quick__icon" style={{ width: 32, height: 32 }}>
                    {a.kind === 'Demande' ? <FileText size={14} /> : <ClipboardList size={14} />}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 650, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.title}</span>
                    <span style={{ display: 'block', fontSize: 11.2, color: 'var(--cp-muted)' }}>{a.kind} · {a.ref} · {formatDate(a.date)}</span>
                  </span>
                  <StatusBadge status={a.status} label={labelFor(a.kind === 'Demande' ? 'request' : 'mission', a.status)} />
                </button>
              ))}
            </div>
          )}
        </CPanel>
      </div>
    </>
  );
}