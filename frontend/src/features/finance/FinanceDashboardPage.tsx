// Tableau de bord du responsable financier — interface UNIQUE de l'espace
// finance. Salutation nominative, badges statistiques numérotés, actions
// rapides, répartition des opérations (anneau avec total au centre), activité
// financière (entrées / sorties) et listes des dernières demandes et opérations.
// Toutes les valeurs proviennent du backend : aucun indicateur fictif.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  FileCheck2,
  FileText,
  Landmark,
  Percent,
  Receipt,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../auth/AuthContext';
import {
  financeApi,
  paymentsApi,
  payoutsApi,
  requestsApi,
  type PaymentItem,
  type PayoutItem,
  type RequestItem,
  type TreasuryAccount,
} from '../../api/endpoints';
import { formatDate, formatDateTime } from '../../common/format';
import { AgentSpinner, AgentStat, StatusPill } from '../agent-centre-appel/agent-ui';
import { displayName } from '../client-particulier/client-ui';
import {
  asList,
  journalRows,
  money,
  statusLabel,
  type FinanceJournalRow,
} from './finance-shared';
import '../../features/operations-manager/operations-manager.css';

interface Indicators {
  volumeTransactions: number;
  commissionsNet: number;
  dueToProviders: number;
  treasuryBalances: { code: string; name: string; balance: number }[];
  pendingValidation: number;
}

const DONUT_COLORS = ['#f59e0b', '#2563eb', '#10b981', '#ef4444'];

const PENDING_PAYMENT = ['pending'];
const PENDING_PAYOUT = ['pending_validation'];
const DONE_PAYMENT = ['confirmed', 'reconciled'];
const DONE_PAYOUT = ['approved'];
const EXECUTED = ['paid', 'executed'];
const REFUSED = ['rejected', 'failed'];

export function FinanceDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [treasury, setTreasury] = useState<TreasuryAccount[]>([]);
  const [journal, setJournal] = useState<FinanceJournalRow[]>([]);
  const [indicators, setIndicators] = useState<Indicators | null>(null);
  const [transmitted, setTransmitted] = useState(0);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(7);

  const load = useMemo(
    () => async () => {
      setLoading(true);
      const [paymentRes, payoutRes, requestRes, treasuryRes, journalRes, indicatorRes] = await Promise.all([
        paymentsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null),
        payoutsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null),
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        financeApi.treasury().catch(() => null),
        financeApi.journal({ pageSize: 100 }).catch(() => null),
        financeApi.indicators().catch(() => null),
      ]);
      setPayments(asList(paymentRes));
      setPayouts(asList(payoutRes));
      const requestList = asList(requestRes);
      setRequests(requestList);
      // Dossiers réellement transmis au financier (étape finance du circuit).
      const candidates = requestList
        .slice()
        .sort((a, b) => new Date(b.updatedAt ?? b.createdAt).getTime() - new Date(a.updatedAt ?? a.createdAt).getTime())
        .slice(0, 30);
      const workflows = await Promise.all(
        candidates.map((request) => requestsApi.getWorkflow(request.publicId).catch(() => null)),
      );
      setTransmitted(workflows.filter((workflow) => workflow?.nextStage === 'finance_review').length);
      setTreasury(Array.isArray(treasuryRes) ? treasuryRes : []);
      setJournal(journalRows(journalRes));
      setIndicators(indicatorRes as Indicators | null);
      setLoading(false);
    },
    [],
  );

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  const stats = useMemo(() => {
    const pendingPayments = payments.filter((p) => PENDING_PAYMENT.includes(p.status)).length;
    const pendingPayouts = payouts.filter((p) => PENDING_PAYOUT.includes(p.status)).length;
    return {
      transmitted,
      pendingPayments,
      pendingPayouts,
      pendingTotal: pendingPayments + pendingPayouts,
      volume: Number(indicators?.volumeTransactions ?? 0),
      commissions: Number(indicators?.commissionsNet ?? 0),
      treasuryTotal: treasury.reduce((sum, account) => sum + Number(account.balance ?? 0), 0),
    };
  }, [payments, payouts, indicators, treasury, transmitted]);

  const donut = useMemo(() => {
    const rows = [
      {
        name: 'En attente de validation',
        value:
          payments.filter((p) => PENDING_PAYMENT.includes(p.status)).length +
          payouts.filter((p) => PENDING_PAYOUT.includes(p.status)).length,
      },
      {
        name: 'Opérations validées',
        value:
          payments.filter((p) => DONE_PAYMENT.includes(p.status)).length +
          payouts.filter((p) => DONE_PAYOUT.includes(p.status)).length,
      },
      {
        name: 'Reversements exécutés',
        value: payouts.filter((p) => EXECUTED.includes(p.status)).length,
      },
      {
        name: 'Rejetées / échouées',
        value:
          payments.filter((p) => REFUSED.includes(p.status)).length +
          payouts.filter((p) => REFUSED.includes(p.status)).length,
      },
    ];
    return rows.map((row, index) => ({ ...row, color: DONUT_COLORS[index] })).filter((row) => row.value > 0);
  }, [payments, payouts]);

  const totalOperations = payments.length + payouts.length;

  const flow = useMemo(() => {
    const today = new Date();
    const data: { name: string; entrees: number; sorties: number }[] = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      const day = new Date(today);
      day.setDate(today.getDate() - i);
      const key = day.toISOString().slice(0, 10);
      const rows = journal.filter((entry) => (entry.entryDate ?? '').slice(0, 10) === key);
      data.push({
        name: day.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
        entrees: rows.reduce((sum, entry) => sum + Number(entry.totalCredit ?? 0), 0),
        sorties: rows.reduce((sum, entry) => sum + Number(entry.totalDebit ?? 0), 0),
      });
    }
    return data;
  }, [journal, days]);

  const recentRequests = useMemo(
    () =>
      requests
        .slice()
        .sort((a, b) => new Date(b.updatedAt ?? b.createdAt).getTime() - new Date(a.updatedAt ?? a.createdAt).getTime())
        .slice(0, 5),
    [requests],
  );

  const recentOperations = useMemo(() => {
    const rows = [
      ...payments.map((payment) => ({
        id: `P-${payment.publicId}`,
        label: 'Paiement',
        reference: payment.publicId,
        detail: payment.missionPublicId ? `Mission ${payment.missionPublicId}` : payment.method,
        amount: Number(payment.amount ?? 0),
        status: payment.status,
        createdAt: payment.createdAt,
        path: '/espace-finance/operations-a-valider',
      })),
      ...payouts.map((payout) => ({
        id: `R-${payout.publicId}`,
        label: 'Reversement',
        reference: payout.publicId,
        detail: payout.providerPublicId ? `Bénéficiaire ${payout.providerPublicId}` : payout.missionPublicId,
        amount: Number(payout.amount ?? 0),
        status: payout.status,
        createdAt: payout.createdAt,
        path: '/espace-finance/reversements',
      })),
    ];
    return rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 5);
  }, [payments, payouts]);

  const greeting = new Date().getHours() >= 18 ? 'Bonsoir' : 'Bonjour';

  return (
    <>
      <section className="cp-hero ops-hero">
        <div className="cp-hero__body">
          <div className="cp-hero__eyebrow">Espace responsable des finances</div>
          <h1>{greeting}, {displayName(user)}</h1>
          <p>
            {stats.transmitted > 0
              ? `${stats.transmitted} dossier(s) transmis par les opérations attendent votre examen financier.`
              : stats.pendingTotal > 0
                ? `${stats.pendingPayments} opération(s) et ${stats.pendingPayouts} reversement(s) attendent votre décision.`
                : 'Aucun dossier transmis ni opération en attente. Votre périmètre financier est à jour.'}
          </p>
        </div>
      </section>

      {/* Indicateurs sans numéros : même disposition que le tableau de bord des opérations. */}
      <div className="ops-stats fin-dashboard-stats">
        <AgentStat
          icon={<FileCheck2 size={18} />}
          label="Dossiers transmis"
          value={stats.transmitted}
          foot="Attendent votre examen"
          tone={stats.transmitted > 0 ? 'warn' : 'accent'}
          onClick={() => navigate('/espace-finance/operations-a-valider')}
        />
        <AgentStat
          icon={<ArrowUpRight size={18} />}
          label="Reversements à valider"
          value={stats.pendingPayouts}
          foot="En attente de décision"
          tone={stats.pendingPayouts > 0 ? 'warn' : 'accent'}
          onClick={() => navigate('/espace-finance/reversements')}
        />
        <AgentStat
          icon={<TrendingUp size={18} />}
          label="Volume transactions"
          value={money(stats.volume)}
          foot="Paiements confirmés"
          tone="ok"
          onClick={() => navigate('/espace-finance/operations-a-valider')}
        />
        <AgentStat
          icon={<Percent size={18} />}
          label="Commissions nettes"
          value={money(Number(indicators?.commissionsNet ?? 0))}
          foot="Encaissées par ALL BUSINESS"
          onClick={() => navigate('/espace-finance/ventes-commissions')}
        />
        <AgentStat
          icon={<Users size={18} />}
          label="Dû aux prestataires"
          value={money(Number(indicators?.dueToProviders ?? 0))}
          foot="Montants restant à reverser"
          tone="warn"
          onClick={() => navigate('/espace-finance/reversements')}
        />
        <AgentStat
          icon={<Landmark size={18} />}
          label="Trésorerie globale"
          value={money(stats.treasuryTotal)}
          foot="Tous comptes confondus"
          onClick={() => navigate('/espace-finance/tresorerie')}
        />
      </div>

      <div className="ops-chart-row">
        <section className="cp-card ops-chart-card">
          <div className="cp-card__head">
            <div>
              <h2>Répartition des opérations</h2>
              <p>Opérations financières enregistrées, tous statuts confondus.</p>
            </div>
            <span className="cp-hint">{totalOperations} opération(s)</span>
          </div>
          <div className="ops-chart-card__body">
            <div className="ops-donut">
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
                <strong>{totalOperations}</strong>
                <span>opérations</span>
              </div>
            </div>
            <div className="ops-legend">
              {donut.length === 0 ? (
                <div className="cp-hint">Aucune opération enregistrée.</div>
              ) : (
                donut.map((item) => (
                  <div key={item.name} className="ops-legend__row">
                    <span className="ops-legend__dot" style={{ background: item.color }} />
                    <span>{item.name}</span>
                    <strong>{item.value}</strong>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        <section className="cp-card ops-chart-card">
          <div className="cp-card__head">
            <div>
              <h2>Activité financière</h2>
              <p>Entrées et sorties enregistrées sur la période.</p>
            </div>
            <div className="ops-chart-actions">
              <select
                className="cp-select ops-period fin-activity-filter"
                value={days}
                onChange={(event) => setDays(Number(event.target.value))}
                aria-label="Période de consultation"
              >
                <option value={7}>7 jours</option>
                <option value={30}>30 jours</option>
                <option value={90}>90 jours</option>
              </select>
            </div>
          </div>
          <div className="ops-chart-card__body ops-chart-card__body--curve">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={flow} margin={{ top: 12, right: 8, bottom: 0, left: -6 }}>
                <defs>
                  <linearGradient id="fin-in" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.24} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="fin-out" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#ef4444" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="#ef4444" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.18)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10 }}
                  interval={days > 30 ? Math.ceil(days / 8) : days > 7 ? 4 : 0}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={62} />
                <Tooltip formatter={(value) => money(value)} contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="entrees"
                  name="Entrées"
                  stroke="#10b981"
                  strokeWidth={2.2}
                  fill="url(#fin-in)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="sorties"
                  name="Sorties"
                  stroke="#ef4444"
                  strokeWidth={2}
                  fill="url(#fin-out)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
            <div className="ops-chart-legend">
              <span><i style={{ background: '#10b981' }} /> Entrées</span>
              <span><i style={{ background: '#ef4444' }} /> Sorties</span>
            </div>
          </div>
        </section>
      </div>

      <div className="ops-chart-row">
        <section className="cp-card ops-recent">
          <div className="cp-card__head">
            <div>
              <h2>Dernières demandes</h2>
              <p>Dossiers récemment mis à jour et transmis au financement.</p>
            </div>
            <button
              type="button"
              className="cp-link"
              onClick={() => navigate('/espace-finance/operations-a-valider')}
            >
              Dossiers transmis <ArrowRight size={13} />
            </button>
          </div>
          <div className="cp-card__body">
            {recentRequests.length === 0 ? (
              <div className="cp-empty"><FileText size={26} />Aucune demande accessible.</div>
            ) : (
              <div className="ops-recent__list">
                {recentRequests.map((request) => (
                  <button
                    key={request.publicId}
                    type="button"
                    className="ops-recent__row"
                    onClick={() => navigate(`/espace-finance/operations-a-valider?dossier=${request.publicId}`)}
                  >
                    <span className="ops-recent__icon"><FileText size={15} /></span>
                    <span className="ops-recent__body">
                      <strong>{request.title}</strong>
                      <small>
                        {request.reference} · {formatDate(request.createdAt)}
                        {request.categoryName ? ` · ${request.categoryName}` : ''}
                      </small>
                    </span>
                    <StatusPill status={request.status} label={statusLabel(request.status)} />
                    <ArrowRight size={14} className="ops-recent__arrow" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="cp-card ops-recent">
          <div className="cp-card__head">
            <div>
              <h2>Dernières opérations</h2>
              <p>Paiements et reversements les plus récents.</p>
            </div>
            <button
              type="button"
              className="cp-link"
              onClick={() => navigate('/espace-finance/reversements')}
            >
              Reversements <ArrowRight size={13} />
            </button>
          </div>
          <div className="cp-card__body">
            {recentOperations.length === 0 ? (
              <div className="cp-empty"><Receipt size={26} />Aucune opération enregistrée.</div>
            ) : (
              <div className="ops-recent__list">
                {recentOperations.map((operation) => (
                  <button
                    key={operation.id}
                    type="button"
                    className="ops-recent__row"
                    onClick={() => navigate(operation.path)}
                  >
                    <span className="ops-recent__icon">
                      {operation.label === 'Paiement' ? <Landmark size={15} /> : <Percent size={15} />}
                    </span>
                    <span className="ops-recent__body">
                      <strong>{operation.label} · {money(operation.amount)}</strong>
                      <small>
                        {operation.reference} · {operation.detail} · {formatDateTime(operation.createdAt)}
                      </small>
                    </span>
                    <StatusPill status={operation.status} label={statusLabel(operation.status)} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
