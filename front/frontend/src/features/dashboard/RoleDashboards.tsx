// Tableaux de bord dédiés — Client entreprise, Prestataire, Vendeur.
// Même structure et identité visuelle que l'espace Client particulier :
// bandeau d'accueil, indicateurs, graphiques, listes récentes et accès rapides.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, Banknote, Bell, CheckCircle2, ClipboardList, FileText, Inbox,
  Megaphone, MessageSquare, Package, PlusCircle, Receipt, ShieldCheck, ShoppingBag,
  ShoppingCart, TrendingUp, UserRound, Wallet, XCircle,
} from 'lucide-react';
import {
  Area, AreaChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, Bar, BarChart,
  XAxis, YAxis, CartesianGrid,
} from 'recharts';
import { useAuth } from '../../auth/AuthContext';
import {
  kycApi, missionsApi, notificationsApi, paymentsApi, payoutsApi, productsApi, receiptsApi,
  requestsApi, supportApi,
  type ConversationItem, type MissionDetail, type MyKycCase, type NotificationItem,
  type PaymentItem, type PayoutItem, type ProductItem, type ProductSale, type ReceiptItem,
  type RequestItem, type SupportTicket,
} from '../../api/endpoints';
import { formatDate, formatDateTime, formatFcfa, statusLabel } from '../../common/format';
import './provider-dashboard.css';

const ACTIVE = ['order_sent', 'accepted', 'deposit_pending', 'in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation'];
const DONE = ['completed', 'closed'];
const CONFIRMED = ['confirmed', 'reconciled'];

function asList<T>(res: { items: T[] } | T[] | null | undefined): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

function Stat({ icon: Icon, label, value, foot }: { icon: typeof FileText; label: string; value: string | number; foot?: string }) {
  return (
    <div className="stat">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span className="stat__icon"><Icon size={17} /></span>
      </div>
      <div className="stat__value">{value}</div>
      <div className="stat__label">{label}</div>
      {foot ? <div className="stat__foot">{foot}</div> : null}
    </div>
  );
}

function Hero({ eyebrow, title, text, actions }: { eyebrow: string; title: string; text: string; actions: { label: string; icon: typeof FileText; onClick: () => void; secondary?: boolean }[] }) {
  return (
    <section className="dash-hero">
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '0.09em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.78)' }}>{eyebrow}</div>
        <h1 style={{ fontSize: 25, fontWeight: 800, margin: '4px 0 6px' }}>{title}</h1>
        <p style={{ fontSize: 13, maxWidth: 760 }}>{text}</p>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {actions.map((a) => {
          const Icon = a.icon;
          return (
            <button
              key={a.label}
              type="button"
              className={a.secondary ? 'btn btn--secondary' : 'btn btn--primary'}
              onClick={a.onClick}
              style={a.secondary ? { background: 'rgba(255,255,255,0.14)', color: '#ffffff', borderColor: 'rgba(255,255,255,0.4)' } : { background: '#ffffff', color: '#1e3a8a' }}
            >
              <Icon size={15} /> {a.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ================================ CLIENT ENTREPRISE ================================ */
export function ClientDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [r, m, p, rec, t] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        missionsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        paymentsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        receiptsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        supportApi.tickets({ pageSize: 100 }).catch(() => null),
      ]);
      if (!alive) return;
      setRequests(asList(r));
      setMissions(asList(m));
      setPayments(asList(p));
      setReceipts(asList(rec));
      setTickets(asList(t));
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const [range, setRange] = useState<'today' | '7' | '30' | '90'>('7');
  const stats = useMemo(() => {
    const paid = payments.filter((p) => CONFIRMED.includes(p.status)).reduce((s, p) => s + Number(p.amount || 0), 0);
    const paidByMission = new Map<string, number>();
    for (const p of payments.filter((x) => CONFIRMED.includes(x.status) && x.missionPublicId)) {
      paidByMission.set(p.missionPublicId!, (paidByMission.get(p.missionPublicId!) ?? 0) + Number(p.amount || 0));
    }
    const due = missions
      .filter((m) => !['closed', 'cancelled', 'refused'].includes(m.status))
      .reduce((sum, m) => sum + Math.max(0, Number(m.amount || 0) - (paidByMission.get(m.publicId) ?? 0)), 0);
    return {
      submitted: requests.length,
      waiting: requests.filter((r) => r.status === 'submitted').length,
      processing: requests.filter((r) => ['submitted', 'in_review', 'assigned', 'mission_created'].includes(r.status)).length,
      running: missions.filter((m) => ACTIVE.includes(m.status)).length,
      done: missions.filter((m) => DONE.includes(m.status)).length,
      paid,
      pendingPayments: payments.filter((p) => !CONFIRMED.includes(p.status) && p.status !== 'failed' && p.status !== 'cancelled').length,
      due,
      claims: tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
    };
  }, [requests, missions, payments, tickets]);

  const requestDonut = useMemo(() => {
    const items = [
      { name: 'Soumises', value: requests.filter((r) => r.status === 'submitted').length, color: '#f59e0b' },
      { name: 'En traitement', value: requests.filter((r) => ['in_review', 'assigned', 'mission_created'].includes(r.status)).length, color: '#2563eb' },
      { name: 'Terminées', value: requests.filter((r) => ['done', 'closed'].includes(r.status)).length, color: '#10b981' },
    ];
    return items.some((d) => d.value > 0) ? items : [{ name: 'Aucune', value: 1, color: '#cbd5e1' }];
  }, [requests]);

  const financialTrend = useMemo(() => {
    const days = range === 'today' ? 1 : range === '7' ? 7 : range === '30' ? 30 : 90;
    const now = new Date();
    const buckets: { label: string; value: number }[] = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(now); d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = days <= 7
        ? d.toLocaleDateString('fr-FR', { weekday: 'short' })
        : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
      const value = payments
        .filter((p) => CONFIRMED.includes(p.status) && String(p.createdAt ?? '').slice(0, 10) === key)
        .reduce((s, p) => s + Number(p.amount || 0), 0);
      buckets.push({ label, value });
    }
    return buckets;
  }, [payments, range]);

  const companyName = user?.businessName?.trim() || 'Votre entreprise';
  const recentRequests = requests.slice(0, 4);
  const recentMissions = missions.slice(0, 4);

  return (
    <>
      <Hero
        eyebrow="Espace client entreprise"
        title={`Bonjour, ${companyName}.`}
        text="Pilotez vos demandes, vos missions et vos finances. Chaque dossier est traité par un agent ALL BUSINESS dédié."
        actions={[
          { label: 'Nouvelle demande', icon: PlusCircle, onClick: () => navigate('/demandes?nouvelle=1') },
          { label: 'Trouver un prestataire', icon: ClipboardList, onClick: () => navigate('/prestataires'), secondary: true },
        ]}
      />

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <Stat icon={FileText} label="Demandes entreprise" value={stats.submitted} foot={`${stats.processing} en traitement`} />
        <Stat icon={FileText} label="Demandes en attente" value={stats.waiting} foot="En attente de prise en charge" />
        <Stat icon={ClipboardList} label="Missions en cours" value={stats.running} foot="Interventions actives" />
        <Stat icon={CheckCircle2} label="Missions terminées" value={stats.done} foot="Clôturées" />
        <Stat icon={Wallet} label="Paiements en attente" value={stats.pendingPayments} foot={`Solde restant : ${formatFcfa(stats.due)}`} />
        <Stat icon={ShieldCheck} label="Réclamations ouvertes" value={stats.claims} foot="Suivi par l'agent" />
      </div>

      <div className="grid-2" style={{ alignItems: 'start', marginBottom: 18 }}>
        <section className="card">
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Répartition des demandes par statut</h2>
            <span className="badge badge--neutral">Total {stats.submitted}</span>
          </div>
          <div style={{ position: 'relative', height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={requestDonut} dataKey="value" nameKey="name" innerRadius={62} outerRadius={86} paddingAngle={3} stroke="none">
                  {requestDonut.map((d, i) => <Cell key={i} fill={d.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--cl-ink)' }}>{stats.submitted}</div>
                <div style={{ fontSize: 11, color: 'var(--cl-muted)' }}>demandes</div>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
            {requestDonut.map((d) => (
              <span key={d.name} className="chip"><i style={{ width: 9, height: 9, borderRadius: 99, background: d.color }} /> {d.name} · {d.value}</span>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Évolution financière</h2>
            <div style={{ display: 'flex', gap: 6 }}>
              {(['today', '7', '30', '90'] as const).map((r) => (
                <button key={r} type="button" className={`btn btn--sm ${range === r ? 'btn--primary' : 'btn--ghost'}`} onClick={() => setRange(r)}>
                  {r === 'today' ? "Aujourd'hui" : r === '7' ? '7 jours' : r === '30' ? '30 jours' : '90 jours'}
                </button>
              ))}
            </div>
          </div>
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={financialTrend} margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
                <defs>
                  <linearGradient id="ent-fin" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--cl-line)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} stroke="var(--cl-muted)" />
                <YAxis tick={{ fontSize: 10 }} stroke="var(--cl-muted)" width={60} />
                <Tooltip formatter={(v) => formatFcfa(Number(v ?? 0))} />
                <Area type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2.2} fill="url(#ent-fin)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Demandes récentes</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/demandes')}>Tout voir <ArrowRight size={13} /></button>
          </div>
          {loading ? <div className="spinner"><span aria-hidden="true" /> Chargement…</div> : null}
          {!loading && recentRequests.length === 0 ? <div className="empty-state">Aucune demande pour le moment.</div> : null}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {recentRequests.map((r) => (
              <button
                key={r.publicId}
                type="button"
                onClick={() => navigate(`/demandes/${r.publicId}`)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', padding: '10px 11px', borderRadius: 11, border: '1px solid var(--cl-line)', background: 'var(--cl-surface)', color: 'var(--cl-ink)', cursor: 'pointer' }}
              >
                <span className="stat__icon" style={{ width: 32, height: 32 }}><FileText size={14} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 650, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</span>
                  <span style={{ display: 'block', fontSize: 11.2, color: 'var(--cl-muted)' }}>{r.reference || r.publicId} · {formatDate(r.createdAt)}</span>
                </span>
                <span className="badge badge--neutral">{statusLabel('request', r.status)}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Missions en cours</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/missions')}>Tout voir <ArrowRight size={13} /></button>
          </div>
          {!loading && recentMissions.length === 0 ? <div className="empty-state">Aucune mission active.</div> : null}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {recentMissions.map((m) => (
              <button
                key={m.publicId}
                type="button"
                onClick={() => navigate(`/missions/${m.publicId}`)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', padding: '10px 11px', borderRadius: 11, border: '1px solid var(--cl-line)', background: 'var(--cl-surface)', color: 'var(--cl-ink)', cursor: 'pointer' }}
              >
                <span className="stat__icon" style={{ width: 32, height: 32 }}><ClipboardList size={14} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 650, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.title || 'Prestation'}</span>
                  <span style={{ display: 'block', fontSize: 11.2, color: 'var(--cl-muted)' }}>{m.publicId} · {formatFcfa(m.amount)}</span>
                </span>
                <span className="badge badge--info">{statusLabel('mission', m.status)}</span>
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('/paiements')}><Wallet size={14} /> Paiements</button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('/recus')}><Receipt size={14} /> {receipts.length} reçu(s)</button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('/messages')}><MessageSquare size={14} /> Messagerie</button>
          </div>
        </section>
      </div>
    </>
  );
}

/* ================================== PRESTATAIRE ================================== */
function ProviderDashboardLegacy() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [kyc, setKyc] = useState<MyKycCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<'all' | 'active' | 'done'>('all');

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [m, p, k] = await Promise.all([
        missionsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        paymentsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        kycApi.me().catch(() => []),
      ]);
      if (!alive) return;
      setMissions(asList(m));
      setPayments(asList(p));
      const cases = Array.isArray(k) ? k : [];
      setKyc(cases[0] ?? null);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const filtered = useMemo(() => {
    if (scope === 'active') return missions.filter((m) => ACTIVE.includes(m.status));
    if (scope === 'done') return missions.filter((m) => DONE.includes(m.status));
    return missions;
  }, [missions, scope]);

  const active = missions.filter((m) => ACTIVE.includes(m.status)).length;
  const done = missions.filter((m) => DONE.includes(m.status)).length;
  const waiting = missions.filter((m) => ['evidence_submitted', 'awaiting_client_confirmation'].includes(m.status)).length;
  const received = payments.filter((p) => CONFIRMED.includes(p.status)).reduce((s, p) => s + Number(p.amount || 0), 0);

  const donut = [
    { name: 'En cours', value: active, color: '#2563eb' },
    { name: 'Terminées', value: done, color: '#1e3a8a' },
    { name: 'En attente', value: waiting, color: '#93c5fd' },
    { name: 'Autres', value: Math.max(0, missions.length - active - done - waiting), color: '#cbd5e1' },
  ].filter((d) => d.value > 0);

  const kycOk = kyc?.status === 'approved';
  const name = user?.businessName?.trim() || `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'Prestataire';

  return (
    <>
      <Hero
        eyebrow="Espace prestataire"
        title={`Bonjour, ${name}.`}
        text="Vos missions, vos échéances et vos paiements au même endroit. Un dossier KYC validé est indispensable pour recevoir des missions."
        actions={[
          { label: 'Mes missions', icon: ClipboardList, onClick: () => navigate('/missions') },
          { label: 'Mon profil professionnel', icon: ShieldCheck, onClick: () => navigate('/profil'), secondary: true },
        ]}
      />

      {!kycOk ? (
        <div className="alert alert--warning" style={{ marginBottom: 16 }}>
          <ShieldCheck size={16} />
          <span>
            {kyc ? `Dossier KYC : ${statusLabel('kyc', kyc.status)}.` : 'Aucun dossier KYC soumis.'} Sans validation,
            aucune mission ne peut vous être attribuée.{' '}
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/kyc')}>Compléter mon dossier</button>
          </span>
        </div>
      ) : null}

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <Stat icon={ClipboardList} label="Missions en cours" value={active} foot={`${waiting} en attente de validation`} />
        <Stat icon={CheckCircle2} label="Missions terminées" value={done} foot={`${missions.length} au total`} />
        <Stat icon={Wallet} label="Paiements reçus" value={formatFcfa(received)} foot={`${payments.length} opération(s)`} />
        <Stat icon={ShieldCheck} label="Statut KYC" value={kyc ? statusLabel('kyc', kyc.status) : 'Non soumis'} foot={kycOk ? 'Éligible aux missions' : 'Éligibilité suspendue'} />
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Répartition des missions</h2>
            <select className="select" style={{ width: 'auto' }} value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
              <option value="all">Tout</option>
              <option value="active">En cours</option>
              <option value="done">Terminées</option>
            </select>
          </div>
          {loading ? <div className="spinner"><span aria-hidden="true" /> Chargement…</div> : null}
          {!loading && filtered.length === 0 ? <div className="empty-state">Aucune mission pour ce filtre.</div> : null}
          {!loading && filtered.length > 0 ? (
            <div style={{ position: 'relative', height: 250 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={donut} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={3}>
                    {donut.map((d) => <Cell key={d.name} fill={d.color} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 27, fontWeight: 800, color: 'var(--cl-ink)' }}>{filtered.length}</div>
                  <div style={{ fontSize: 11, color: 'var(--cl-muted)' }}>missions</div>
                </div>
              </div>
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
            {donut.map((d) => (
              <span key={d.name} className="chip"><i style={{ width: 9, height: 9, borderRadius: 99, background: d.color }} /> {d.name} · {d.value}</span>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Missions récentes</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/missions')}>Tout voir <ArrowRight size={13} /></button>
          </div>
          {!loading && filtered.slice(0, 5).length === 0 ? <div className="empty-state">Aucune mission.</div> : null}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filtered.slice(0, 5).map((m) => (
              <button key={m.publicId} type="button" onClick={() => navigate(`/missions/${m.publicId}`)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', padding: '10px 11px', borderRadius: 11, border: '1px solid var(--cl-line)', background: 'var(--cl-surface)', color: 'var(--cl-ink)', cursor: 'pointer' }}>
                <span className="stat__icon" style={{ width: 32, height: 32 }}><ClipboardList size={14} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 650, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.title || 'Prestation'}</span>
                  <span style={{ display: 'block', fontSize: 11.2, color: 'var(--cl-muted)' }}>{m.publicId} · {formatFcfa(m.amount)}</span>
                </span>
                <span className="badge badge--info">{statusLabel('mission', m.status)}</span>
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('/paiements')}><Wallet size={14} /> Paiements</button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('/reversements')}><Receipt size={14} /> Reversements</button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('/messages')}><MessageSquare size={14} /> Messagerie</button>
          </div>
        </section>
      </div>
    </>
  );
}

/* ================================== PRESTATAIRE ================================== */
export function ProviderDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [notifs, setNotifs] = useState<NotificationItem[]>([]);
  const [kyc, setKyc] = useState<MyKycCase | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [m, p, n, k] = await Promise.all([
        missionsApi.list().catch(() => null),
        payoutsApi.list().catch(() => null),
        notificationsApi.list({ page: 1, pageSize: 30 }).catch(() => null),
        kycApi.me().catch(() => [] as MyKycCase[]),
      ]);
      if (!alive) return;
      setMissions(asList(m));
      setPayouts(asList(p));
      setNotifs(asList(n));
      setKyc(Array.isArray(k) ? k[0] ?? null : null);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const received = missions.filter((m) => m.status === 'order_sent').length;
  const accepted = missions.filter((m) => ['accepted', 'deposit_pending', 'in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation'].includes(m.status)).length;
  const rejected = missions.filter((m) => m.status === 'refused').length;
  const completed = missions.filter((m) => ['completed', 'closed'].includes(m.status)).length;
  const pendingPayouts = payouts.filter((p) => !['paid', 'rejected', 'failed'].includes(p.status)).reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const paidPayouts = payouts.filter((p) => p.status === 'paid').reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const totalMissions = missions.length;

  const decisionDonut = [
    { name: 'Reçues', value: received, color: '#f59e0b' },
    { name: 'Acceptées', value: accepted, color: '#2563eb' },
    { name: 'Rejetées', value: rejected, color: '#ef4444' },
  ];
  const executionDonut = [
    { name: 'En cours', value: missions.filter((m) => ['in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation'].includes(m.status)).length, color: '#0ea5e9' },
    { name: 'Terminées', value: completed, color: '#10b981' },
    { name: 'En attente', value: received + missions.filter((m) => ['accepted', 'deposit_pending'].includes(m.status)).length, color: '#8b5cf6' },
  ];

  const trend = useMemo(() => {
    const months: { key: string; label: string; value: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: d.toLocaleDateString('fr-FR', { month: 'short' }),
        value: 0,
      });
    }
    for (const m of missions) {
      const d = new Date(m.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const slot = months.find((x) => x.key === key);
      if (slot) slot.value += 1;
    }
    return months;
  }, [missions]);

  const activities = useMemo(() => {
    const rows: { id: string; date: string; title: string; detail: string; link: string }[] = [];
    for (const m of missions) {
      for (const h of m.history ?? []) {
        rows.push({
          id: `h-${m.publicId}-${h.id}`,
          date: h.createdAt,
          title: `${m.publicId} · ${statusLabel('mission', h.toStatus)}`,
          detail: h.reason || m.title || 'Mise à jour de la mission',
          link: `/missions/${m.publicId}`,
        });
      }
    }
    for (const p of payouts) {
      rows.push({
        id: `p-${p.publicId}`,
        date: p.paidAt ?? p.createdAt,
        title: `Reversement ${statusLabel('payout', p.status)}`,
        detail: `${p.missionPublicId} · ${formatFcfa(p.amount)}`,
        link: '/reversements',
      });
    }
    return rows.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
  }, [missions, payouts]);

  const name = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || user?.businessName?.trim() || 'Prestataire';
  const kycOk = kyc?.status === 'approved';
  const unread = notifs.filter((n) => n.status !== 'delivered' && n.status !== 'read').length;

  const widgets = [
    { label: 'Missions reçues', value: received, foot: 'En attente de votre décision', icon: Inbox, path: '/missions', tone: 'warn' },
    { label: 'Missions acceptées', value: accepted, foot: 'Ordres signés ou en exécution', icon: CheckCircle2, path: '/missions', tone: 'blue' },
    { label: 'Missions rejetées', value: rejected, foot: 'Motifs transmis aux opérations', icon: XCircle, path: '/missions', tone: 'red' },
    { label: 'Missions terminées', value: completed, foot: 'Exécution confirmée ou clôturée', icon: ClipboardList, path: '/missions', tone: 'green' },
    { label: 'Reversements en attente', value: formatFcfa(pendingPayouts), foot: `${payouts.filter((p) => !['paid', 'rejected', 'failed'].includes(p.status)).length} opération(s)`, icon: Wallet, path: '/reversements', tone: 'violet' },
    { label: 'Reversements effectués', value: formatFcfa(paidPayouts), foot: `${payouts.filter((p) => p.status === 'paid').length} opération(s) payée(s)`, icon: Banknote, path: '/reversements', tone: 'teal' },
  ];

  return (
    <div className="pdash">
      <Hero
        eyebrow="Espace prestataire"
        title={`Bonjour, ${name}.`}
        text="Consultez vos missions, suivez vos reversements et votre profil professionnel."
        actions={[
          { label: 'Mes missions', icon: ClipboardList, onClick: () => navigate('/missions') },
          { label: 'Mon profil', icon: UserRound, onClick: () => navigate('/profil'), secondary: true },
        ]}
      />

      {!kycOk ? (
        <div className="alert alert--warning" style={{ marginBottom: 14 }}>
          <ShieldCheck size={16} />
          <span>
            {kyc ? `Dossier KYC : ${statusLabel('kyc', kyc.status)}.` : 'Aucun dossier KYC soumis.'} Sans validation, aucune mission ne peut vous être attribuée.{' '}
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/profil')}>Compléter mon dossier</button>
          </span>
        </div>
      ) : null}

      <div className="pdash-widgets">
        {widgets.map((widget) => {
          const Icon = widget.icon;
          return (
            <button key={widget.label} type="button" className={`pdash-widget pdash-widget--${widget.tone}`} onClick={() => navigate(widget.path)}>
              <span className="pdash-widget__icon"><Icon size={17} /></span>
              <span className="pdash-widget__value">{widget.value}</span>
              <span className="pdash-widget__label">{widget.label}</span>
              <span className="pdash-widget__foot">{widget.foot}</span>
            </button>
          );
        })}
      </div>

      <div className="pdash-charts">
        <section className="card pdash-chart">
          <div className="pdash-chart__head"><h2>Exécution des missions</h2><span className="pdash-total">{totalMissions} missions</span></div>
          <div className="pdash-chart__body">
            <ResponsiveContainer width="100%" height={190}>
              <PieChart>
                <Pie data={executionDonut.some((d) => d.value) ? executionDonut : [{ name: 'Aucune', value: 1, color: '#cbd5e1' }]} dataKey="value" innerRadius={58} outerRadius={82} paddingAngle={3} stroke="none">
                  {(executionDonut.some((d) => d.value) ? executionDonut : [{ color: '#cbd5e1' }]).map((entry, index) => <Cell key={index} fill={entry.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="pdash-chart__center"><strong>{totalMissions}</strong><small>missions</small></div>
          </div>
          <div className="pdash-legend">{executionDonut.map((d) => <span key={d.name}><i style={{ background: d.color }} /> {d.name} · {d.value}</span>)}</div>
        </section>

        <section className="card pdash-chart pdash-chart--trend">
          <div className="pdash-chart__head"><h2>Activité des 6 derniers mois</h2><span className="pdash-total">Montée / descente</span></div>
          <div style={{ height: 214, marginTop: 4 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend} margin={{ top: 12, right: 10, bottom: 0, left: -22 }}>
                <defs>
                  <linearGradient id="pdash-area" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--cl-line)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10.5 }} stroke="var(--cl-muted)" />
                <YAxis allowDecimals={false} tick={{ fontSize: 10.5 }} stroke="var(--cl-muted)" width={34} />
                <Tooltip formatter={(value) => [`${Number(value)} mission(s)`, 'Missions reçues']} />
                <Area type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2.4} fill="url(#pdash-area)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="pdash-bottom">
        <section className="card pdash-quick">
          <div className="pdash-chart__head"><h2>Accès rapides</h2></div>
          <div className="pdash-quick__grid">
            {[
              { label: 'Mes missions', hint: `${received} à traiter`, icon: ClipboardList, path: '/missions' },
              { label: 'Incidents et assistance', hint: 'Déclarer et suivre', icon: AlertTriangle, path: '/support' },
              { label: 'Rémunérations', hint: formatFcfa(pendingPayouts), icon: Wallet, path: '/reversements' },
              { label: 'Mon profil', hint: kycOk ? 'KYC validé' : 'Compléter le KYC', icon: UserRound, path: '/profil' },
            ].map((quick) => {
              const Icon = quick.icon;
              return (
                <button key={quick.label} type="button" className="pdash-quick__item" onClick={() => navigate(quick.path)}>
                  <span className="pdash-widget__icon"><Icon size={16} /></span>
                  <span><b>{quick.label}</b><small>{quick.hint}</small></span>
                  <ArrowRight size={15} />
                </button>
              );
            })}
          </div>
        </section>

        <section className="card pdash-ops">
          <div className="pdash-chart__head">
            <h2>Opérations effectuées</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/historique-missions')}>Tout voir</button>
          </div>
          {loading ? <div className="spinner"><span aria-hidden="true" /> Chargement…</div> : null}
          {!loading && activities.length === 0 ? <div className="empty-state">Aucune opération enregistrée.</div> : null}
          <div className="pdash-ops__list">
            {activities.map((activity) => (
              <button key={activity.id} type="button" onClick={() => navigate(activity.link)} className="pdash-ops__row">
                <span className="pdash-ops__dot" />
                <span><b>{activity.title}</b><small>{formatDateTime(activity.date)} · {activity.detail}</small></span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className="pdash-bottom">
        <section className="card pdash-notifs">
          <div className="pdash-chart__head">
            <h2><Bell size={15} /> Dernières notifications</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/notifications')}>Tout voir{unread ? ` (${unread})` : ''}</button>
          </div>
          {notifs.length === 0 ? <div className="empty-state">Aucune notification.</div> : null}
          <div className="pdash-ops__list">
            {notifs.slice(0, 5).map((notif) => (
              <button key={notif.id} type="button" onClick={() => navigate(notif.link || '/notifications')} className="pdash-ops__row">
                <span className={`pdash-ops__dot${notif.status === 'read' || notif.status === 'delivered' ? '' : ' is-new'}`} />
                <span><b>{notif.title}</b><small>{formatDateTime(notif.createdAt)} · {notif.body}</small></span>
              </button>
            ))}
          </div>
        </section>

        <section className="card pdash-notifs">
          <div className="pdash-chart__head"><h2>Activités récentes</h2><button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/historique-missions')}>Historique</button></div>
          <div className="pdash-ops__list">
            {activities.map((activity) => (
              <button key={`recent-${activity.id}`} type="button" onClick={() => navigate(activity.link)} className="pdash-ops__row">
                <span className="pdash-ops__dot" />
                <span><b>{activity.detail}</b><small>{formatDateTime(activity.date)} · {activity.title}</small></span>
              </button>
            ))}
            {!loading && activities.length === 0 ? <div className="empty-state">Aucune activité récente.</div> : null}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ==================================== VENDEUR ==================================== */
export function VendeurDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [sales, setSales] = useState<ProductSale[]>([]);
  const [orders, setOrders] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [p, s, c] = await Promise.all([
        productsApi.mine().catch(() => []),
        productsApi.sales().catch(() => []),
        supportApi.conversations().catch(() => []),
      ]);
      if (!alive) return;
      setProducts(Array.isArray(p) ? p : []);
      setSales(Array.isArray(s) ? s : []);
      setConversationsSafe(c);
      setLoading(false);
    })();
    function setConversationsSafe(list: ConversationItem[] | unknown) {
      setOrders(Array.isArray(list) ? (list as ConversationItem[]).filter((x) => x.subject.startsWith('Commande produit')) : []);
    }
    return () => { alive = false; };
  }, []);

  const published = products.filter((p) => p.status === 'published');
  const pending = products.filter((p) => p.status === 'pending_review');
  const revenue = sales.reduce((s, v) => s + Number(v.saleAmountFcfa || 0), 0);
  const net = sales.reduce((s, v) => s + Number(v.netSellerFcfa || 0), 0);

  const monthly = useMemo(() => {
    const map = new Map<string, number>();
    for (const sale of sales) {
      const d = new Date(sale.soldAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      map.set(key, (map.get(key) ?? 0) + Number(sale.saleAmountFcfa || 0));
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b)).slice(-6)
      .map(([key, value]) => ({ mois: key.slice(5), ventes: value }));
  }, [sales]);

  const storeName = user?.businessName?.trim() || `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'Votre boutique';

  return (
    <>
      <Hero
        eyebrow="Espace vendeur"
        title={`Bienvenue, ${storeName}.`}
        text="Gérez vos offres, suivez vos commandes clients et vos revenus depuis un espace commercial unique."
        actions={[
          { label: 'Publier une offre', icon: PlusCircle, onClick: () => navigate('/mes-produits?nouveau=1') },
          { label: 'Commandes clients', icon: ShoppingCart, onClick: () => navigate('/commandes') },
          { label: 'Commandes clients', icon: ShoppingCart, onClick: () => navigate('/commandes') },
          { label: 'Commandes clients', icon: ShoppingCart, onClick: () => navigate('/commandes') },
          { label: 'Voir les commandes', icon: ShoppingCart, onClick: () => navigate('/commandes'), secondary: true },
        ]}
      />

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <Stat icon={TrendingUp} label="Chiffre d’affaires" value={formatFcfa(revenue)} foot={`Net vendeur : ${formatFcfa(net)}`} />
        <Stat icon={ShoppingBag} label="Ventes enregistrées" value={sales.length} foot="Via la mise en relation ALL BUSINESS" />
        <Stat icon={ShoppingCart} label="Commandes reçues" value={orders.length} foot="Suivi client & agent" />
        <Stat icon={Package} label="Offres publiées" value={published.length} foot={`${pending.length} en validation`} />
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Ventes par mois</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/ventes')}>Détail <ArrowRight size={13} /></button>
          </div>
          {loading ? <div className="spinner"><span aria-hidden="true" /> Chargement…</div> : null}
          {!loading && monthly.length === 0 ? <div className="empty-state">Aucune vente enregistrée pour le moment.</div> : null}
          {!loading && monthly.length > 0 ? (
            <div style={{ height: 250 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--cl-line)" />
                  <XAxis dataKey="mois" tick={{ fontSize: 11 }} stroke="var(--cl-muted)" />
                  <YAxis tick={{ fontSize: 11 }} stroke="var(--cl-muted)" width={70} />
                  <Tooltip formatter={(v) => formatFcfa(Number(v ?? 0))} />
                  <Bar dataKey="ventes" fill="#2563eb" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : null}
        </section>

        <section className="card">
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Commandes récentes</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/commandes')}>Tout voir <ArrowRight size={13} /></button>
          </div>
          {!loading && orders.length === 0 ? <div className="empty-state">Aucune commande reçue pour le moment.</div> : null}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {orders.slice(0, 4).map((o) => (
              <button key={o.publicId} type="button" onClick={() => navigate('/commandes')}
                style={{ display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', padding: '10px 11px', borderRadius: 11, border: '1px solid var(--cl-line)', background: 'var(--cl-surface)', color: 'var(--cl-ink)', cursor: 'pointer' }}>
                <span className="stat__icon" style={{ width: 32, height: 32 }}><ShoppingCart size={14} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 650, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.subject.replace('Commande produit — ', '')}</span>
                  <span style={{ display: 'block', fontSize: 11.2, color: 'var(--cl-muted)' }}>{o.requestPublicId ?? o.publicId} · {formatDate(o.createdAt)}</span>
                </span>
                <span className="chip"><MessageSquare size={12} /> {o.messageCount}</span>
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('/mes-produits')}><Package size={14} /> Mes offres</button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('/publicites')}><Megaphone size={14} /> Promotions</button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('/paiements')}><Wallet size={14} /> Revenus</button>
          </div>
        </section>
      </div>
    </>
  );
}
