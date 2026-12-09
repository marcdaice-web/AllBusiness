// Tableau de bord du vendeur — même disposition que le responsable des opérations :
// salutation datée, quatre badges numérotés, deux graphiques sur une ligne,
// quatre accès rapides à gauche et les dernières opérations à droite.
// Toutes les valeurs proviennent des API réelles (produits, ventes, commandes).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { productsApi, supportApi, type ProductItem, type ProductSale } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { AgentSpinner } from '../agent-centre-appel/agent-ui';
import { formatFcfa } from '../../common/format';
import { displayName } from '../client-particulier/client-ui';
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, Inbox, MessageSquare, Package,
  Plus, ShoppingCart, Tag, Truck, Wallet,
} from 'lucide-react';
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import '../client-particulier/client-particulier.css';
import '../agent-centre-appel/agent-centre-appel.css';
import '../operations-manager/operations-manager.css';
import './vendeur.css';
import './vendeur-products.css';

const DONUT_COLORS = ['#2563eb', '#f59e0b', '#10b981', '#dc2626'];

const ORDER_PREFIX = 'Commande produit';

type OrderRow = {
  publicId: string;
  subject?: string | null;
  clientName?: string | null;
  amount?: number | null;
  messageCount?: number | null;
  createdAt?: string | null;
  requestPublicId?: string | null;
};

const publishedStatuses = ['published'];
const pendingStatuses = ['pending_review'];

export function VendeurDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [sales, setSales] = useState<ProductSale[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [days, setDays] = useState(7);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [p, s, conversations] = await Promise.all([
        productsApi.mine(),
        productsApi.sales(),
        supportApi.conversations().catch(() => []),
      ]);
      setProducts(Array.isArray(p) ? p : []);
      setSales(Array.isArray(s) ? s : []);
      const list = Array.isArray(conversations) ? conversations : [];
      setOrders(
        (list as OrderRow[]).filter((c) => (c.subject ?? '').startsWith(ORDER_PREFIX)),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Tableau de bord indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const published = products.filter((p) => publishedStatuses.includes(p.status)).length;
  const pending = products.filter((p) => pendingStatuses.includes(p.status)).length;
  const rejected = products.filter((p) => p.status === 'rejected').length;

  const confirmedSales = useMemo(() => sales.filter((s) => s.status !== 'cancelled'), [sales]);
  const revenue = confirmedSales.reduce((sum, s) => sum + (s.netSellerFcfa ?? 0), 0);

  // Une commande est « à traiter » tant que le client est le seul à avoir écrit.
  const isWaiting = useCallback((order: OrderRow) => (order.messageCount ?? 0) <= 1, []);
  const ordersToProcess = orders.filter(isWaiting).length;

  const cutoff = useMemo(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (days - 1));
    return date;
  }, [days]);

  const periodSales = useMemo(
    () => confirmedSales.filter((s) => s.soldAt && new Date(s.soldAt) >= cutoff),
    [confirmedSales, cutoff],
  );

  const donut = useMemo(() => {
    const waiting = orders.filter(isWaiting).length;
    const answered = orders.length - waiting;
    return [
      { name: 'Commandes traitées', value: answered },
      { name: 'Commandes à traiter', value: waiting },
    ]
      .map((row, index) => ({ ...row, color: DONUT_COLORS[index] }))
      .filter((row) => row.value > 0);
  }, [orders, isWaiting]);

  const curve = useMemo(() => {
    const data: { name: string; ventes: number }[] = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      data.push({
        name: d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
        ventes: confirmedSales
          .filter((s) => (s.soldAt ?? '').slice(0, 10) === key)
          .reduce((sum, x) => sum + (x.saleAmountFcfa ?? 0), 0),
      });
    }
    const half = Math.floor(data.length / 2) || 1;
    const previous = data.slice(0, half).reduce((sum, row) => sum + row.ventes, 0);
    const current = data.slice(-half).reduce((sum, row) => sum + row.ventes, 0);
    const trend = previous === 0 ? (current > 0 ? 100 : 0) : Math.round(((current - previous) / previous) * 100);
    return { data, trend, up: trend >= 0 };
  }, [confirmedSales, days]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; quantity: number; amount: number }>();
    for (const s of periodSales) {
      const entry = map.get(s.productName) ?? { name: s.productName, quantity: 0, amount: 0 };
      entry.quantity += 1;
      entry.amount += s.saleAmountFcfa ?? 0;
      map.set(s.productName, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.quantity - a.quantity || b.amount - a.amount).slice(0, 3);
  }, [periodSales]);

  const recent = useMemo(() => {
    const rows: {
      key: string;
      kind: 'order' | 'sale';
      title: string;
      detail: string;
      date: string;
      amount: number | null;
    }[] = [
      ...orders.map((o) => ({
        key: `o-${o.publicId}`,
        kind: 'order' as const,
        title: o.subject?.replace(`${ORDER_PREFIX} — `, '') || 'Commande client',
        detail: o.clientName ? `Client : ${o.clientName}` : 'Commande reçue',
        date: o.createdAt ?? '',
        amount: o.amount ?? null,
      })),
      ...confirmedSales.map((s) => ({
        key: `s-${s.publicId}`,
        kind: 'sale' as const,
        title: s.productName,
        detail: `Vente à ${s.buyerName}`,
        date: s.soldAt ?? '',
        amount: s.saleAmountFcfa ?? null,
      })),
    ];
    return rows
      .filter((row) => row.date)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);
  }, [orders, confirmedSales]);

  const greeting = new Date().getHours() >= 18 ? 'Bonsoir' : 'Bonjour';
  // Salutation personnalisée : prénom et nom du vendeur (le nom commercial reste le repli).
  const personName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
  const name = personName || displayName(user);

  const quickLinks = [
    { label: 'Ajouter un produit', hint: 'Déposer une nouvelle publication', icon: Plus, to: '/vendeur/products/nouveau' },
    { label: 'Mes commandes', hint: `${ordersToProcess} commande(s) à traiter`, icon: ShoppingCart, to: '/vendeur/orders' },
    { label: 'Mes ventes', hint: `${confirmedSales.length} vente(s) enregistrée(s)`, icon: Truck, to: '/vendeur/sales' },
    { label: 'Revenus et reversements', hint: `${formatFcfa(revenue)} nets`, icon: Wallet, to: '/vendeur/revenue' },
  ];

  if (loading) return <AgentSpinner label="Préparation de votre tableau de bord…" />;

  return (
    <>
      <section className="cp-hero ops-hero vd-hero">
        <div className="cp-hero__body">
          <div className="cp-hero__eyebrow">Espace vendeur</div>
          <h1>{greeting}, {name}</h1>
          <p>
            {ordersToProcess > 0
              ? `${ordersToProcess} commande(s) à traiter et ${published} produit(s) publié(s).`
              : `${published} produit(s) publié(s) et ${confirmedSales.length} vente(s) enregistrée(s).`}
          </p>
        </div>
      </section>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}

      <div className="ops-stat-badges ops-stat-badges--4 vd-stat-badges">
        <button type="button" className="cp-stat" style={{ cursor: 'pointer' }} onClick={() => navigate('/vendeur/products')}>
          <div className="cp-stat__top">
            <span className="cp-stat__icon"><Package size={17} /></span>
          </div>
          <span className="cp-stat__value">{published}</span>
          <span className="cp-stat__label">Produits publiés</span>
          <span className="cp-stat__foot">{pending} en attente de validation</span>
        </button>
        <button type="button" className="cp-stat" style={{ cursor: 'pointer' }} onClick={() => navigate('/vendeur/orders')}>
          <div className="cp-stat__top">
            <span className="cp-stat__icon"><ShoppingCart size={17} /></span>
          </div>
          <span className="cp-stat__value">{ordersToProcess}</span>
          <span className="cp-stat__label">Commandes à traiter</span>
          <span className="cp-stat__foot">Sur {orders.length} commande(s) reçue(s)</span>
        </button>
        <button type="button" className="cp-stat" style={{ cursor: 'pointer' }} onClick={() => navigate('/vendeur/sales')}>
          <div className="cp-stat__top">
            <span className="cp-stat__icon"><Truck size={17} /></span>
          </div>
          <span className="cp-stat__value">{confirmedSales.length}</span>
          <span className="cp-stat__label">Ventes réalisées</span>
          <span className="cp-stat__foot">{pending} produit(s) en validation</span>
        </button>
        <button type="button" className="cp-stat" style={{ cursor: 'pointer' }} onClick={() => navigate('/vendeur/revenue')}>
          <div className="cp-stat__top">
            <span className="cp-stat__icon"><Wallet size={17} /></span>
          </div>
          <span className="cp-stat__value vd-stat__money">{formatFcfa(revenue)}</span>
          <span className="cp-stat__label">Revenus nets à recevoir</span>
          <span className="cp-stat__foot">Commission ALL BUSINESS déduite</span>
        </button>
      </div>

      <div className="ops-chart-row vd-chart-row">
        <section className="cp-card ops-chart-card">
          <div className="cp-card__head">
            <div>
              <h2>Répartition des commandes</h2>
              <p>Commandes reçues depuis votre vitrine.</p>
            </div>
            <span className="cp-hint">{orders.length} commande(s)</span>
          </div>
          <div className="ops-chart-card__body">
            <div className="ops-donut vd-donut">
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
              <div className="ops-donut__center">
                <strong>{orders.length}</strong>
                <span>commandes</span>
              </div>
            </div>
            <div className="ops-legend">
              {donut.length === 0 ? (
                <div className="cp-hint">Aucune commande enregistrée.</div>
              ) : donut.map((item) => (
                <div key={item.name} className="ops-legend__row">
                  <span className="ops-legend__dot" style={{ background: item.color }} />
                  <span>{item.name}</span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="cp-card ops-chart-card vd-evolution">
          <div className="cp-card__head">
            <div>
              <h2>Évolution des ventes</h2>
              <p>Chiffre d'affaires et produits les plus vendus sur la période.</p>
            </div>
            <div className="ops-chart-actions">
              <span className={`ops-trend${curve.up ? ' is-up' : ' is-down'}`}>
                {curve.up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                {curve.trend > 0 ? '+' : ''}{curve.trend} %
              </span>
              <select
                className="cp-select ops-period"
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                aria-label="Période de consultation"
              >
                <option value={7}>7 jours</option>
                <option value={15}>15 jours</option>
                <option value={30}>30 jours</option>
              </select>
            </div>
          </div>
          <div className="ops-chart-card__body ops-chart-card__body--curve vd-evolution__body">
            <div className="vd-evolution__chart">
              <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={curve.data} margin={{ top: 12, right: 8, bottom: 0, left: -18 }}>
                <defs>
                  <linearGradient id="vd-ventes" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.18)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10 }}
                  interval={days > 15 ? 4 : days > 7 ? 2 : 0}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={34} />
                <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} formatter={(v: any) => formatFcfa(Number(v))} />
                <Area
                  type="monotone"
                  dataKey="ventes"
                  name="Ventes"
                  stroke="#2563eb"
                  strokeWidth={2.2}
                  fill="url(#vd-ventes)"
                  isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="vd-top-products">
              <div className="vd-top-products__head">
                <Tag size={13} /> Produits les plus vendus
              </div>
              {topProducts.length === 0 ? (
                <div className="cp-hint">Aucune vente sur les {days} derniers jours.</div>
              ) : (
                <ol className="vd-top-products__list">
                  {topProducts.map((p) => (
                    <li key={p.name}>
                      <span className="vd-top-products__name">{p.name}</span>
                      <span className="vd-top-products__qty">{p.quantity} vente(s)</span>
                      <strong>{formatFcfa(p.amount)}</strong>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </section>
      </div>

      <div className="vd-bottom-row">
        <section className="cp-card vd-quick-card">
          <div className="cp-card__head">
            <div>
              <h2>Accès rapides</h2>
              <p>Vos principales opérations commerciales.</p>
            </div>
          </div>
          <div className="cp-card__body">
            <div className="vd-quick-grid">
              {quickLinks.map(({ label, hint, icon: Icon, to }) => (
                <button key={to} type="button" className="vd-quick" onClick={() => navigate(to)}>
                  <span className="vd-quick__icon"><Icon size={16} /></span>
                  <span className="vd-quick__text">
                    <strong>{label}</strong>
                    <small>{hint}</small>
                  </span>
                  <ArrowRight size={14} className="vd-quick__arrow" />
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="cp-card ops-recent vd-recent-card">
          <div className="cp-card__head">
            <div>
              <h2>Dernières opérations</h2>
              <p>Commandes et ventes les plus récentes.</p>
            </div>
            <button type="button" className="cp-link" onClick={() => navigate('/vendeur/history')}>
              Historique <ArrowRight size={13} />
            </button>
          </div>
          <div className="cp-card__body">
            {recent.length === 0 ? (
              <div className="cp-empty"><Inbox size={28} />Aucune opération récente.</div>
            ) : (
              <div className="ops-recent__list">
                {recent.map((row) => (
                  <button
                    key={row.key}
                    type="button"
                    className="ops-recent__row"
                    onClick={() => navigate(row.kind === 'order' ? '/vendeur/orders' : '/vendeur/sales')}
                  >
                    <span className="ops-recent__icon">
                      {row.kind === 'order' ? <MessageSquare size={15} /> : <Truck size={15} />}
                    </span>
                    <span className="ops-recent__body">
                      <strong>{row.title}</strong>
                      <small>
                        {row.detail}
                        {row.amount !== null ? ` · ${formatFcfa(row.amount)}` : ''}
                        {row.date ? ` · ${new Date(row.date).toLocaleDateString('fr-FR')}` : ''}
                      </small>
                    </span>
                    <ArrowRight size={14} className="ops-recent__arrow" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {rejected > 0 ? (
        <section className="cp-card ops-alert-card">
          <div className="cp-card__head">
            <div>
              <h2><Package size={16} /> Publications refusées</h2>
              <p>{rejected} publication(s) ont été refusée(s). Consultez Mes produits.</p>
            </div>
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate('/vendeur/products')}>
              Ouvrir
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}
