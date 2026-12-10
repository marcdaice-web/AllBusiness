// Finance & trésorerie — ALL BUSINESS : interface du responsable financier.
// Tableau de bord (4 badges numérotés, accès rapides + anneau, courbe),
// sections standardisées (opérations à valider, reversements, trésorerie,
// soldes et rapprochement, ventes et commissions) avec badges numérotés
// cliquables, filtres + recherche sous les badges, tableau détaillé et
// colonne Actions (icône œil). Barème officiel des commissions.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import {
  financeApi,
  paymentsApi,
  payoutsApi,
  productsApi,
  type JournalItem,
  type TreasuryAccount,
  type PaymentItem,
  type PayoutItem,
  type ProductSale,
} from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDateTime, formatFcfa } from '../../common/format';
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
import {
  Alert,
  Badge,
  Button,
  Empty,
  Input,
  Modal,
  Select,
  Spinner,
  DataTable,
} from '../../components/ui';
import { Eye } from 'lucide-react';
import { ExportActions } from '../../components/ui/ExportActions';
import '../../features/operations-manager/operations-manager.css';

// ----- Types -----

type SectionKey = 'operations' | 'payouts' | 'treasury' | 'recon' | 'sales';

interface Transfer {
  publicId: string;
  fromAccountCode: string;
  toAccountCode: string;
  amount: number;
  motif?: string;
  status: string;
  createdAt?: string;
}

interface Indicator {
  volumeTransactions: number;
  commissionsNet: number;
  dueToProviders: number;
  treasuryBalances: { code: string; name: string; balance: number }[];
  reconciliationGaps: { count: number; total: number };
  pendingValidation: number;
}

// ----- Constants -----

const DONUT_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

/** Statuts affichés en badges numérotés, par section. */
const SECTION_STATUSES: Record<SectionKey, string[]> = {
  operations: ['pending', 'confirmed', 'rejected', 'failed'],
  payouts: ['pending_validation', 'approved', 'paid', 'rejected', 'failed'],
  treasury: ['pending_validation', 'approved', 'executed', 'rejected'],
  recon: ['open', 'resolved'],
  sales: ['completed', 'pending', 'cancelled'],
};

/** Libellés français des statuts techniques. */
const STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  confirmed: 'Confirmé',
  rejected: 'Rejeté',
  failed: 'Échoué',
  pending_validation: 'En validation',
  approved: 'Approuvé',
  paid: 'Payé',
  executed: 'Exécuté',
  open: 'Ouvert',
  resolved: 'Résolu',
  completed: 'Validée',
  cancelled: 'Annulée',
};

// ----- Helpers -----

function asList<T>(res: { items: T[] } | T[] | null | undefined): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

function statusKey(row: Record<string, unknown>): string {
  return String(row.status ?? '');
}

// ----- Main component -----

export function FinancePage({ initialSection = 'operations' }: { initialSection?: SectionKey }) {
  const { can, roles } = useAuth();
  const [treasury, setTreasury] = useState<TreasuryAccount[]>([]);
  const [journal, setJournal] = useState<JournalItem[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [recons, setRecons] = useState<Record<string, unknown>[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [sales, setSales] = useState<ProductSale[]>([]);
  const [rates, setRates] = useState<Record<string, unknown>[]>([]);
  const [indicators, setIndicators] = useState<Indicator | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(true);

  const [activeSection, setActiveSection] = useState<SectionKey>(initialSection);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const sectionAnchorRef = useRef<HTMLDivElement>(null);

  // Naviguer depuis le sidebar vers une autre section réinitialise les filtres.
  useEffect(() => {
    setActiveSection(initialSection);
    setStatusFilter('');
    setAppliedSearch('');
    setSearch('');
  }, [initialSection]);

  // Arriver depuis le sidebar sur une section précise amène directement aux badges.
  useEffect(() => {
    if (loading || initialSection === 'operations') return;
    const timer = window.setTimeout(() => {
      sectionAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [loading, initialSection]);

  // Détails (icône œil) : paires libellé/valeur de la ligne sélectionnée.
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTitle, setDetailTitle] = useState('');
  const [detailFields, setDetailFields] = useState<{ label: string; value: string }[]>([]);

  // ----- Chargement -----
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const tasks: Promise<unknown>[] = [
        financeApi.treasury().then((a) => setTreasury(a || [])).catch(() => setTreasury([])),
        financeApi.journal({ pageSize: 100 }).then((j) => setJournal(asList(j as { items: JournalItem[] } | JournalItem[]))).catch(() => setJournal([])),
        financeApi.indicators().then((i) => setIndicators(i as unknown as Indicator)).catch(() => setIndicators(null)),
        financeApi.commissionRates().then((r) => setRates(asList(r as Record<string, unknown>[]))).catch(() => setRates([])),
      ];
      if (can('finance.transfer')) {
        tasks.push(financeApi.transfers().then((t) => setTransfers(asList(t as unknown as Transfer[]))).catch(() => setTransfers([])));
      }
      if (can('finance.reconcile')) {
        tasks.push(financeApi.reconciliations().then((r) => setRecons(asList(r as Record<string, unknown>[]))).catch(() => setRecons([])));
      }
      if (can('payment.view_all') || can('payment.validate')) {
        tasks.push(paymentsApi.list({ scope: 'all', pageSize: 100 }).then((p) => setPayments(asList(p as { items: PaymentItem[] } | PaymentItem[]))).catch(() => setPayments([])));
      }
      if (can('payout.view_all') || can('payout.validate')) {
        tasks.push(payoutsApi.list({ scope: 'all', pageSize: 100 }).then((p) => setPayouts(asList(p as { items: PayoutItem[] } | PayoutItem[]))).catch(() => setPayouts([])));
      }
      tasks.push(productsApi.sales().then((s) => setSales(asList(s as ProductSale[]))).catch(() => setSales([])));
      await Promise.all(tasks);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Données financières indisponibles.');
    } finally {
      setLoading(false);
    }
  }, [can]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!info) return;
    const timer = window.setTimeout(() => setInfo(''), 2000);
    return () => window.clearTimeout(timer);
  }, [info]);

  const act = async (fn: () => Promise<unknown>, okMsg: string) => {
    setError(''); setInfo('');
    try { await fn(); setInfo(okMsg); void load(); }
    catch (err) { setError(err instanceof ApiError ? err.message : 'Action refusée.'); }
  };

  const onSectionChange = (key: SectionKey) => {
    setActiveSection(key);
    setStatusFilter('');
    setAppliedSearch('');
    setSearch('');
  };

  const openDetails = (title: string, fields: { label: string; value: string }[]) => {
    setDetailTitle(title);
    setDetailFields(fields);
    setDetailOpen(true);
  };

  // ----- Barème des commissions -----
  const [rateOpen, setRateOpen] = useState(false);
  const [rateError, setRateError] = useState('');
  const [rateForm, setRateForm] = useState({ sector: '', subcategory: '', ratePct: '', minAmount: '', maxAmount: '', notes: '' });

  const saveRate = async (e: React.FormEvent) => {
    e.preventDefault(); setRateError('');
    try {
      await financeApi.createCommissionRate({
        sector: rateForm.sector.trim(),
        subcategory: rateForm.subcategory.trim() || null,
        ratePct: Number(rateForm.ratePct),
        minAmount: rateForm.minAmount ? Number(rateForm.minAmount) : null,
        maxAmount: rateForm.maxAmount ? Number(rateForm.maxAmount) : null,
        notes: rateForm.notes.trim() || null,
      });
      setRateOpen(false);
      setRateForm({ sector: '', subcategory: '', ratePct: '', minAmount: '', maxAmount: '', notes: '' });
      void load();
    } catch (err) { setRateError(err instanceof ApiError ? err.message : 'Enregistrement refusé.'); }
  };

  const removeRate = async (id: number) => {
    if (!window.confirm('Supprimer cette ligne du barème ?')) return;
    await act(() => financeApi.deleteCommissionRate(id), 'Ligne supprimée.');
  };

  // ----- Transferts -----
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferError, setTransferError] = useState('');
  const [tForm, setTForm] = useState({ fromAccountCode: 'BANK', toAccountCode: 'CASH', amount: '', motif: '' });

  const prepareTransfer = async (e: React.FormEvent) => {
    e.preventDefault(); setTransferError('');
    try {
      await financeApi.prepareTransfer({
        fromAccountCode: tForm.fromAccountCode,
        toAccountCode: tForm.toAccountCode,
        amount: Number(tForm.amount),
        motif: tForm.motif.trim(),
      });
      setTransferOpen(false);
      void load();
    } catch (err) {
      setTransferError(err instanceof ApiError ? err.message : 'Préparation refusée (fonds insuffisants ?).');
    }
  };

  // ----- Rapprochement -----
  const [reconOpen, setReconOpen] = useState(false);
  const [reconError, setReconError] = useState('');
  const [rForm, setRForm] = useState({ accountCode: 'CASH', observedBalance: '', observations: '' });

  const saveRecon = async (e: React.FormEvent) => {
    e.preventDefault(); setReconError('');
    try {
      await financeApi.reconcile({
        accountCode: rForm.accountCode,
        observedBalance: Number(rForm.observedBalance || 0),
        observations: rForm.observations.trim(),
      });
      setReconOpen(false);
      setInfo("Rapprochement enregistré — l'écart est conservé.");
      void load();
    } catch (err) { setReconError(err instanceof ApiError ? err.message : 'Rapprochement refusé.'); }
  };

  // ----- Graphiques -----
  const [days, setDays] = useState(7);

  const donut = useMemo(() => {
    const rows = (indicators?.treasuryBalances ?? []).map((b) => ({ name: b.name || b.code, value: Math.max(0, b.balance) }));
    return rows.map((r, i) => ({ ...r, color: DONUT_COLORS[i % DONUT_COLORS.length] })).filter((r) => r.value > 0);
  }, [indicators]);

  const curve = useMemo(() => {
    const today = new Date();
    const data: { name: string; ecritures: number; volume: number }[] = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
      const dayEntries = journal.filter((e) => (e.entryDate ?? '').slice(0, 10) === key);
      data.push({
        name: label,
        ecritures: dayEntries.length,
        volume: dayEntries.reduce((s, e) => s + Number(e.totalDebit ?? 0), 0),
      });
    }
    return data;
  }, [journal, days]);

  // ----- Filtrage (recherche + statut) -----
  const needle = appliedSearch.trim().toLowerCase();

  const filterRows = <T extends Record<string, unknown>>(rows: T[], fields: (r: T) => string) =>
    rows.filter((r) => {
      if (statusFilter && statusKey(r) !== statusFilter) return false;
      if (!needle) return true;
      return fields(r).toLowerCase().includes(needle);
    });

  const paymentRows = filterRows(payments as unknown as Record<string, unknown>[], (r) =>
    `${r.publicId ?? ''} ${r.missionPublicId ?? ''} ${r.reference ?? ''}`);
  const payoutRows = filterRows(payouts as unknown as Record<string, unknown>[], (r) =>
    `${r.publicId ?? ''} ${r.providerPublicId ?? ''} ${r.missionPublicId ?? ''}`);
  const transferRows = filterRows(transfers as unknown as Record<string, unknown>[], (r) =>
    `${r.publicId ?? ''} ${r.fromAccountCode ?? ''} ${r.toAccountCode ?? ''} ${r.motif ?? ''}`);
  const reconRows = filterRows(recons as unknown as Record<string, unknown>[], (r) =>
    `${r.accountCode ?? ''} ${r.observations ?? ''}`);
  const saleRows = filterRows(sales as unknown as Record<string, unknown>[], (r) =>
    `${r.publicId ?? ''} ${r.productName ?? ''} ${r.sellerName ?? ''} ${r.buyerName ?? ''}`);

  const rowsForSection = (section: SectionKey): Record<string, unknown>[] => {
    switch (section) {
      case 'operations': return paymentRows;
      case 'payouts': return payoutRows;
      case 'treasury': return transferRows;
      case 'recon': return reconRows;
      case 'sales': return saleRows;
    }
  };

  const countsForSection = (section: SectionKey): Record<string, number> => {
    const rows = rowsForSection(section);
    const counts: Record<string, number> = {};
    SECTION_STATUSES[section].forEach((st) => {
      counts[st] = rows.filter((r) => statusKey(r) === st).length;
    });
    return counts;
  };

  // Le responsable financier n'utilise QUE l'espace finance dédié : cette page
  // historique ne sert plus qu'à l'agent financier (comptes & dépôts).
  if (roles.includes('finance_validator')) {
    return <Navigate to="/espace-finance/tresorerie" replace />;
  }

  if (loading) return <Spinner label="Chargement de la finance…" />;

  const ind = indicators;
  const totalTreasury = (ind?.treasuryBalances ?? []).reduce((s, b) => s + Number(b.balance ?? 0), 0);

  // Barre de recherche + filtre de statut (sous les badges de chaque section).
  const statusOptions = SECTION_STATUSES[activeSection];
  const filtersBar = (
    <div className="ops-filters">
      <div className="ops-filters__row">
        <label className="cp-field ops-filter-search">
          <span>Recherche</span>
          <div className="ops-search-line">
            <input
              className="cp-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') setAppliedSearch(search); }}
              placeholder="Référence, dossier, prestataire…"
            />
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setAppliedSearch(search)}>Rechercher</button>
            <button
              type="button"
              className="cp-btn cp-btn--ghost cp-btn--sm"
              onClick={() => { setSearch(''); setAppliedSearch(''); setStatusFilter(''); }}
            >
              Réinitialiser
            </button>
          </div>
        </label>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Tous</option>
            {statusOptions.map((s) => <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>)}
          </select>
        </label>
      </div>
    </div>
  );

  // Badges numérotés de statut, cliquables : ils filtrent le tableau.
  const statusBadges = (
    <div className="ops-stats" style={{ gridTemplateColumns: `repeat(${Math.min(statusOptions.length, 5)}, minmax(0, 1fr))` }}>
      {statusOptions.map((st, index) => {
        const counts = countsForSection(activeSection);
        return (
          <div
            key={st}
            className={`cpb-step-badge${statusFilter === st ? ' is-active' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => setStatusFilter(statusFilter === st ? '' : st)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setStatusFilter(statusFilter === st ? '' : st); }}
          >
            <span className="cpb-step-badge__text">
              <strong>{counts[st]}</strong>
              <small>{STATUS_LABELS[st] ?? st}</small>
            </span>
          </div>
        );
      })}
    </div>
  );

  const detailButton = (title: string, fields: { label: string; value: string }[]) => (
    <button
      type="button"
      className="cp-icon-btn"
      title="Consulter les détails"
      aria-label="Consulter les détails"
      onClick={() => openDetails(title, fields)}
    >
      <Eye size={15} />
    </button>
  );

  return (
    <>
      {/* ---- En-tête ---- */}
      <div className="cp-hero ops-hero">
        <div className="cp-hero__body">
          <div className="cp-hero__eyebrow">Espace responsable financier</div>
          <h1>Finance & trésorerie</h1>
          <p>
            {ind?.pendingValidation
              ? `${ind.pendingValidation} opération(s) en attente de validation.`
              : 'Aucune opération en attente de validation.'}
          </p>
        </div>
      </div>

      {/* ---- 4 badges numérotés : principaux indicateurs financiers ---- */}
      <div className="ops-stats">
        <div className="cpb-step-badge" role="button" tabIndex={0} onClick={() => onSectionChange('operations')}>
          <span className="cpb-step-badge__text"><strong>{formatFcfa(ind?.volumeTransactions ?? 0)}</strong><small>Volume transactions</small></span>
        </div>
        <div className="cpb-step-badge" role="button" tabIndex={0} onClick={() => onSectionChange('operations')}>
          <span className="cpb-step-badge__text"><strong>{formatFcfa(ind?.commissionsNet ?? 0)}</strong><small>Commissions nettes</small></span>
        </div>
        <div className="cpb-step-badge" role="button" tabIndex={0} onClick={() => onSectionChange('payouts')}>
          <span className="cpb-step-badge__text"><strong>{formatFcfa(ind?.dueToProviders ?? 0)}</strong><small>Dû aux prestataires</small></span>
        </div>
        <div className="cpb-step-badge" role="button" tabIndex={0} onClick={() => onSectionChange('treasury')}>
          <span className="cpb-step-badge__text"><strong>{formatFcfa(totalTreasury)}</strong><small>Trésorerie totale</small></span>
        </div>
      </div>

      {/* ---- Accès rapides + anneau de répartition / courbe d'évolution ---- */}
      <div className="ops-chart-row">
        <section className="cp-card ops-chart-card">
          <div className="cp-card__head">
            <div><h2>Répartition de la trésorerie</h2><p>Soldes par compte.</p></div>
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
                    isAnimationActive={false}
                  >
                    {(donut.length ? donut : [{ color: '#e6e9f1' }]).map((entry, index) => (
                      <Cell key={index} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="ops-donut__center"><strong>{formatFcfa(totalTreasury)}</strong><span>total</span></div>
            </div>
            <div className="ops-legend">
              {donut.length === 0 ? (
                <div className="cp-hint">Aucun compte avec solde.</div>
              ) : donut.map((item) => (
                <div key={item.name} className="ops-legend__row">
                  <span className="ops-legend__dot" style={{ background: item.color }} />
                  <span>{item.name}</span>
                  <strong>{formatFcfa(item.value)}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="cp-card ops-chart-card">
          <div className="cp-card__head">
            <div><h2>Évolution de l'activité financière</h2><p>Écritures et volume sur la période.</p></div>
            <select className="cp-select ops-period" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Période">
              <option value={7}>7 jours</option>
              <option value={30}>30 jours</option>
              <option value={90}>90 jours</option>
            </select>
          </div>
          <div className="ops-chart-card__body ops-chart-card__body--curve">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={curve} margin={{ top: 12, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.18)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10 }}
                  interval={days > 30 ? Math.ceil(days / 8) : days > 7 ? 4 : 0}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={34} />
                <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                <Area type="monotone" dataKey="ecritures" name="Écritures" stroke="#2563eb" strokeWidth={2.2} fill="rgba(37,99,235,.18)" isAnimationActive={false} />
                <Area type="monotone" dataKey="volume" name="Volume" stroke="#10b981" strokeWidth={2} fill="rgba(16,185,129,.12)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* ---- Dossiers et opérations à traiter ---- */}
      <section className="cp-card ops-recent">
        <div className="cp-card__head">
          <div><h2>Dossiers et opérations à traiter</h2><p>Accès directs aux fonctionnalités concernées.</p></div>
        </div>
        <div className="cp-card__body">
          <div className="ops-recent__list">
            {[
              { label: 'Opérations à valider', sub: `${payments.filter((p) => p.status === 'pending').length} paiement(s) en attente`, key: 'operations' as SectionKey, icon: '€' },
              { label: 'Reversements à valider', sub: `${payouts.filter((p) => p.status === 'pending_validation').length} reversement(s) en attente`, key: 'payouts' as SectionKey, icon: '↑' },
              { label: 'Trésorerie', sub: `${transfers.filter((t) => t.status === 'pending_validation').length} transfert(s) en attente`, key: 'treasury' as SectionKey, icon: '≡' },
              { label: 'Soldes et rapprochement', sub: `${recons.length} rapprochement(s) enregistré(s)`, key: 'recon' as SectionKey, icon: '!' },
              { label: 'Ventes et commissions', sub: `${sales.length} vente(s) enregistrée(s)`, key: 'sales' as SectionKey, icon: '%' },
            ].map((item) => (
              <button key={item.key} type="button" className="ops-recent__row" onClick={() => onSectionChange(item.key)}>
                <span className="ops-recent__icon">{item.icon}</span>
                <span className="ops-recent__body"><strong>{item.label}</strong><small>{item.sub}</small></span>
                <span className="ops-recent__arrow">›</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      {/* ---- Sections standardisées ---- */}
      <div className="agent-history-tabs" ref={sectionAnchorRef} style={{ scrollMarginTop: 76 }}>
        {([
          { key: 'operations' as SectionKey, label: 'Opérations à valider' },
          { key: 'payouts' as SectionKey, label: 'Reversements à valider' },
          { key: 'treasury' as SectionKey, label: 'Trésorerie' },
          { key: 'recon' as SectionKey, label: 'Soldes et rapprochement' },
          { key: 'sales' as SectionKey, label: 'Ventes et commissions' },
        ]).map((t) => (
          <button
            key={t.key}
            type="button"
            className={activeSection === t.key ? 'is-active' : ''}
            onClick={() => onSectionChange(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* -- Opérations à valider -- */}
      {activeSection === 'operations' && (
        <>
          {statusBadges}
          {filtersBar}
          <section className="cp-card">
            <div className="cp-card__head">
              <div><h2>Opérations à valider</h2><p>Paiements enregistrés, en attente de validation.</p></div>
              <ExportActions resource="payments" label="Exporter" />
            </div>
            <div className="cp-card__body">
              {paymentRows.length === 0 ? <Empty>Aucune opération.</Empty> : (
                <DataTable
                  columns={[
                    { key: 'ref', header: 'Référence' },
                    { key: 'mission', header: 'Mission' },
                    { key: 'amount', header: 'Montant' },
                    { key: 'status', header: 'Statut' },
                    { key: 'actions', header: 'Actions' },
                  ]}
                  rows={paymentRows.map((p) => [
                    String(p.publicId ?? ''),
                    String(p.missionPublicId ?? '—'),
                    <span className="money">{formatFcfa(Number(p.amount ?? 0))}</span>,
                    <Badge status={String(p.status ?? 'neutral')} label={STATUS_LABELS[String(p.status ?? '')] ?? String(p.status ?? '')} />,
                    <div className="row-actions">
                      {detailButton('Détails de l\'opération', [
                        { label: 'Référence', value: String(p.publicId ?? '—') },
                        { label: 'Mission', value: String(p.missionPublicId ?? '—') },
                        { label: 'Montant', value: formatFcfa(Number(p.amount ?? 0)) },
                        { label: 'Statut', value: STATUS_LABELS[String(p.status ?? '')] ?? String(p.status ?? '') },
                        { label: 'Créé le', value: p.createdAt ? formatDateTime(String(p.createdAt)) : '—' },
                      ])}
                      {p.status === 'pending' && can('payment.validate') ? (
                        <>
                          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void act(() => paymentsApi.validate(String(p.publicId), 'approve'), 'Paiement approuvé.')}>Approuver</button>
                          <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => void act(() => paymentsApi.validate(String(p.publicId), 'reject', 'Non conforme'), 'Paiement rejeté.')}>Rejeter</button>
                        </>
                      ) : null}
                    </div>,
                  ])}
                />
              )}
            </div>
          </section>
        </>
      )}

      {/* -- Reversements à valider -- */}
      {activeSection === 'payouts' && (
        <>
          {statusBadges}
          {filtersBar}
          <section className="cp-card">
            <div className="cp-card__head">
              <div><h2>Reversements à valider</h2><p>Reversements aux prestataires.</p></div>
            </div>
            <div className="cp-card__body">
              {payoutRows.length === 0 ? <Empty>Aucun reversement.</Empty> : (
                <DataTable
                  columns={[
                    { key: 'ref', header: 'Référence' },
                    { key: 'provider', header: 'Prestataire' },
                    { key: 'amount', header: 'Montant' },
                    { key: 'status', header: 'Statut' },
                    { key: 'actions', header: 'Actions' },
                  ]}
                  rows={payoutRows.map((p) => [
                    String(p.publicId ?? ''),
                    String(p.providerPublicId ?? '—'),
                    <span className="money">{formatFcfa(Number(p.amount ?? 0))}</span>,
                    <Badge status={String(p.status ?? 'neutral')} label={STATUS_LABELS[String(p.status ?? '')] ?? String(p.status ?? '')} />,
                    <div className="row-actions">
                      {detailButton('Détails du reversement', [
                        { label: 'Référence', value: String(p.publicId ?? '—') },
                        { label: 'Mission', value: String(p.missionPublicId ?? '—') },
                        { label: 'Prestataire', value: String(p.providerPublicId ?? '—') },
                        { label: 'Montant', value: formatFcfa(Number(p.amount ?? 0)) },
                        { label: 'Statut', value: STATUS_LABELS[String(p.status ?? '')] ?? String(p.status ?? '') },
                      ])}
                      {p.status === 'pending_validation' && can('payout.validate') ? (
                        <>
                          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void act(() => payoutsApi.validate(String(p.publicId), 'approve'), 'Reversement approuvé.')}>Approuver</button>
                          <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => void act(() => payoutsApi.validate(String(p.publicId), 'reject', 'Non conforme'), 'Reversement rejeté.')}>Rejeter</button>
                        </>
                      ) : null}
                      {p.status === 'approved' && can('payout.pay') ? (
                        <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void act(() => payoutsApi.pay(String(p.publicId)), 'Reversement payé.')}>Payer</button>
                      ) : null}
                    </div>,
                  ])}
                />
              )}
            </div>
          </section>
        </>
      )}

      {/* -- Trésorerie -- */}
      {activeSection === 'treasury' && (
        <>
          {statusBadges}
          {filtersBar}
          <section className="cp-card">
            <div className="cp-card__head">
              <div><h2>Comptes de trésorerie</h2><p>Soldes calculés (R9).</p></div>
              {can('finance.transfer') ? (
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setTransferOpen(true)}>+ Préparer un transfert</button>
              ) : null}
            </div>
            <div className="cp-card__body">
              {treasury.length === 0 ? <Empty>Aucun compte accessible.</Empty> : (
                <ul className="kv-list">
                  {treasury.map((a) => (
                    <li key={a.code}><span>{a.name} ({a.code})</span><strong className="money">{formatFcfa(a.balance)}</strong></li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {can('finance.transfer') ? (
            <section className="cp-card">
              <div className="cp-card__head">
                <div><h2>Dépôts / retraits</h2><p>Transferts entre comptes.</p></div>
              </div>
              <div className="cp-card__body">
                {transferRows.length === 0 ? <Empty>Aucun transfert.</Empty> : (
                  <DataTable
                    columns={[
                      { key: 'ref', header: 'Référence' },
                      { key: 'from', header: 'Source' },
                      { key: 'to', header: 'Destination' },
                      { key: 'amount', header: 'Montant' },
                      { key: 'status', header: 'Statut' },
                      { key: 'actions', header: 'Actions' },
                    ]}
                    rows={transferRows.map((t) => [
                      String(t.publicId ?? ''),
                      String(t.fromAccountCode ?? '—'),
                      String(t.toAccountCode ?? '—'),
                      <span className="money">{formatFcfa(Number(t.amount ?? 0))}</span>,
                      <Badge status={String(t.status ?? 'neutral')} label={STATUS_LABELS[String(t.status ?? '')] ?? String(t.status ?? '')} />,
                      <div className="row-actions">
                        {detailButton('Détails du transfert', [
                          { label: 'Référence', value: String(t.publicId ?? '—') },
                          { label: 'Compte source', value: String(t.fromAccountCode ?? '—') },
                          { label: 'Compte destination', value: String(t.toAccountCode ?? '—') },
                          { label: 'Montant', value: formatFcfa(Number(t.amount ?? 0)) },
                          { label: 'Motif', value: String(t.motif ?? '—') },
                          { label: 'Statut', value: STATUS_LABELS[String(t.status ?? '')] ?? String(t.status ?? '') },
                        ])}
                        {t.status === 'pending_validation' ? (
                          <>
                            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void act(() => financeApi.validateTransfer(String(t.publicId), 'approve'), 'Transfert approuvé.')}>Approuver</button>
                            <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => void act(() => financeApi.validateTransfer(String(t.publicId), 'reject', 'Non conforme'), 'Transfert rejeté.')}>Rejeter</button>
                          </>
                        ) : null}
                        {t.status === 'approved' ? (
                          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void act(() => financeApi.executeTransfer(String(t.publicId)), 'Transfert exécuté.')}>Exécuter</button>
                        ) : null}
                      </div>,
                    ])}
                  />
                )}
              </div>
            </section>
          ) : null}
        </>
      )}

      {/* -- Soldes et rapprochement -- */}
      {activeSection === 'recon' && (
        <>
          {statusBadges}
          {filtersBar}
          {can('finance.reconcile') ? (
            <section className="cp-card">
              <div className="cp-card__head">
                <div><h2>Rapprochements</h2><p>L'écart est conservé et expliqué (§12.7).</p></div>
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setReconOpen(true)}>+ Enregistrer</button>
              </div>
              <div className="cp-card__body">
                {reconRows.length === 0 ? <Empty>Aucun rapprochement.</Empty> : (
                  <DataTable
                    columns={[
                      { key: 'account', header: 'Compte' },
                      { key: 'ecart', header: 'Écart' },
                      { key: 'date', header: 'Date' },
                      { key: 'actions', header: 'Actions' },
                    ]}
                    rows={reconRows.map((r) => [
                      String(r.accountCode ?? '—'),
                      <span className="money">{formatFcfa(Number(r.difference ?? 0))}</span>,
                      r.createdAt ? formatDateTime(String(r.createdAt)) : '—',
                      <div className="row-actions">
                        {detailButton('Détails du rapprochement', [
                          { label: 'Compte', value: String(r.accountCode ?? '—') },
                          { label: 'Écart', value: formatFcfa(Number(r.difference ?? 0)) },
                          { label: 'Observations', value: String(r.observations ?? '—') },
                          { label: 'Date', value: r.createdAt ? formatDateTime(String(r.createdAt)) : '—' },
                        ])}
                      </div>,
                    ])}
                  />
                )}
              </div>
            </section>
          ) : null}

          <section className="cp-card">
            <div className="cp-card__head">
              <div><h2>Journal des écritures</h2><p>Écritures immuables, équilibrées débit/crédit.</p></div>
              <ExportActions resource="journal" label="Exporter le journal" />
            </div>
            <div className="cp-card__body">
              {journal.length === 0 ? <Empty>Aucune écriture visible.</Empty> : (
                <DataTable
                  columns={[
                    { key: 'ref', header: 'Référence' },
                    { key: 'date', header: 'Date' },
                    { key: 'desc', header: 'Description' },
                    { key: 'source', header: 'Origine' },
                    { key: 'debit', header: 'Total débit' },
                    { key: 'credit', header: 'Total crédit' },
                  ]}
                  rows={journal.map((e) => [
                    e.reference,
                    formatDateTime(e.entryDate),
                    e.description,
                    <Badge status="neutral" label={e.sourceType} />,
                    <span className="money">{formatFcfa(e.totalDebit)}</span>,
                    <span className="money">{formatFcfa(e.totalCredit)}</span>,
                  ])}
                />
              )}
            </div>
          </section>
        </>
      )}

      {/* -- Ventes et commissions -- */}
      {activeSection === 'sales' && (
        <>
          {statusBadges}
          {filtersBar}
          <section className="cp-card">
            <div className="cp-card__head">
              <div><h2>Ventes et commissions vendeurs</h2><p>Ventes issues de la mise en relation.</p></div>
            </div>
            <div className="cp-card__body">
              {saleRows.length === 0 ? <Empty>Aucune vente enregistrée.</Empty> : (
                <DataTable
                  columns={[
                    { key: 'ref', header: 'Référence' },
                    { key: 'produit', header: 'Produit' },
                    { key: 'vendeur', header: 'Vendeur' },
                    { key: 'acheteur', header: 'Acheteur' },
                    { key: 'montant', header: 'Montant' },
                    { key: 'commission', header: 'Commission' },
                    { key: 'net', header: 'Net vendeur' },
                    { key: 'actions', header: 'Actions' },
                  ]}
                  rows={saleRows.map((s) => [
                    String(s.publicId ?? ''),
                    String(s.productName ?? '—'),
                    String(s.sellerName ?? '—'),
                    String(s.buyerName ?? '—'),
                    <span className="money">{formatFcfa(Number(s.saleAmountFcfa ?? 0))}</span>,
                    <span className="money">{formatFcfa(Number(s.commissionAmountFcfa ?? 0))}</span>,
                    <span className="money">{formatFcfa(Number(s.netSellerFcfa ?? 0))}</span>,
                    <div className="row-actions">
                      {detailButton('Détails de la vente', [
                        { label: 'Référence', value: String(s.publicId ?? '—') },
                        { label: 'Produit', value: String(s.productName ?? '—') },
                        { label: 'Vendeur', value: String(s.sellerName ?? '—') },
                        { label: 'Acheteur', value: String(s.buyerName ?? '—') },
                        { label: 'Montant de la vente', value: formatFcfa(Number(s.saleAmountFcfa ?? 0)) },
                        { label: 'Taux de commission', value: `${Number(s.commissionRatePct ?? 0)} %` },
                        { label: 'Commission', value: formatFcfa(Number(s.commissionAmountFcfa ?? 0)) },
                        { label: 'Net vendeur', value: formatFcfa(Number(s.netSellerFcfa ?? 0)) },
                        { label: 'Statut', value: STATUS_LABELS[String(s.status ?? '')] ?? String(s.status ?? '') },
                        { label: 'Vendue le', value: s.soldAt ? formatDateTime(String(s.soldAt)) : '—' },
                      ])}
                    </div>,
                  ])}
                />
              )}
            </div>
          </section>

          {/* Barème officiel des commissions */}
          <section className="cp-card">
            <div className="cp-card__head">
              <div>
                <h2>Tableau officiel des commissions</h2>
                <p>Barème organisé par secteur et sous-catégorie. Intégration du barème officiel dès réception de l'affiche.</p>
              </div>
              {can('commission.manage') ? (
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setRateOpen(true)}>+ Ajouter un taux</button>
              ) : null}
            </div>
            <div className="cp-card__body">
              {rates.length === 0 ? (
                <Empty>Aucun barème enregistré pour le moment. La structure est prête à accueillir le barème officiel dès réception de l'affiche.</Empty>
              ) : (
                <DataTable
                  columns={[
                    { key: 'secteur', header: 'Secteur' },
                    { key: 'souscat', header: 'Sous-catégorie' },
                    { key: 'taux', header: 'Commission (%)' },
                    { key: 'min', header: 'Montant min' },
                    { key: 'max', header: 'Montant max' },
                    { key: 'notes', header: 'Notes' },
                    { key: 'actions', header: 'Actions' },
                  ]}
                  rows={rates.map((r) => [
                    String(r.sector ?? ''),
                    String(r.subcategory ?? '—'),
                    `${Number(r.rate_pct ?? 0)} %`,
                    r.min_amount != null ? formatFcfa(Number(r.min_amount)) : '—',
                    r.max_amount != null ? formatFcfa(Number(r.max_amount)) : '—',
                    String(r.notes ?? ''),
                    <div className="row-actions">
                      {detailButton('Détails du taux', [
                        { label: 'Secteur', value: String(r.sector ?? '—') },
                        { label: 'Sous-catégorie', value: String(r.subcategory ?? '—') },
                        { label: 'Commission', value: `${Number(r.rate_pct ?? 0)} %` },
                        { label: 'Montant min', value: r.min_amount != null ? formatFcfa(Number(r.min_amount)) : '—' },
                        { label: 'Montant max', value: r.max_amount != null ? formatFcfa(Number(r.max_amount)) : '—' },
                        { label: 'Notes', value: String(r.notes ?? '—') },
                      ])}
                      {can('commission.manage') ? (
                        <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => void removeRate(Number(r.id))}>Supprimer</button>
                      ) : null}
                    </div>,
                  ])}
                />
              )}
            </div>
          </section>
        </>
      )}

      {/* ---- Modales ---- */}
      <Modal open={detailOpen} title={detailTitle} onClose={() => setDetailOpen(false)}>
        <ul className="kv-list">
          {detailFields.map((field) => (
            <li key={field.label}><span>{field.label}</span><strong>{field.value}</strong></li>
          ))}
        </ul>
      </Modal>

      <Modal open={transferOpen} title="Dépôt / retrait entre comptes" onClose={() => setTransferOpen(false)}>
        {transferError ? <Alert kind="error">{transferError}</Alert> : null}
        <form onSubmit={prepareTransfer}>
          <Select label="Compte source" value={tForm.fromAccountCode} onChange={(v) => setTForm({ ...tForm, fromAccountCode: v })} options={treasury.map((a) => ({ value: a.code, label: a.name }))} />
          <Select label="Compte destination" value={tForm.toAccountCode} onChange={(v) => setTForm({ ...tForm, toAccountCode: v })} options={treasury.map((a) => ({ value: a.code, label: a.name }))} />
          <Input label="Montant (FCFA)" type="number" value={tForm.amount} onChange={(v) => setTForm({ ...tForm, amount: v })} required />
          <Input label="Motif" value={tForm.motif} onChange={(v) => setTForm({ ...tForm, motif: v })} required />
          <p className="card-note">Au-dessus du seuil (500 000 FCFA par défaut), un valideur distinct est requis (R4).</p>
          <Button type="submit" disabled={!tForm.amount || !tForm.motif}>Préparer</Button>
        </form>
      </Modal>

      <Modal open={reconOpen} title="Rapprochement de caisse" onClose={() => setReconOpen(false)}>
        {reconError ? <Alert kind="error">{reconError}</Alert> : null}
        <form onSubmit={saveRecon}>
          <Select label="Compte à ajuster" value={rForm.accountCode} onChange={(v) => setRForm({ ...rForm, accountCode: v })} options={treasury.map((a) => ({ value: a.code, label: a.name }))} />
          <Input label="Solde constaté (FCFA)" type="number" value={rForm.observedBalance} onChange={(v) => setRForm({ ...rForm, observedBalance: v })} required />
          <Input label="Observations" value={rForm.observations} onChange={(v) => setRForm({ ...rForm, observations: v })} required />
          <Button type="submit" disabled={!rForm.observedBalance || !rForm.observations.trim()}>Enregistrer</Button>
        </form>
      </Modal>

      <Modal open={rateOpen} title="Ajouter un taux au barème" onClose={() => setRateOpen(false)}>
        {rateError ? <Alert kind="error">{rateError}</Alert> : null}
        <form onSubmit={saveRate}>
          <Input label="Secteur" value={rateForm.sector} onChange={(v) => setRateForm({ ...rateForm, sector: v })} required />
          <Input label="Sous-catégorie (optionnel)" value={rateForm.subcategory} onChange={(v) => setRateForm({ ...rateForm, subcategory: v })} />
          <Input label="Commission (%)" type="number" value={rateForm.ratePct} onChange={(v) => setRateForm({ ...rateForm, ratePct: v })} required />
          <Input label="Montant min (FCFA)" type="number" value={rateForm.minAmount} onChange={(v) => setRateForm({ ...rateForm, minAmount: v })} />
          <Input label="Montant max (FCFA)" type="number" value={rateForm.maxAmount} onChange={(v) => setRateForm({ ...rateForm, maxAmount: v })} />
          <Input label="Notes" value={rateForm.notes} onChange={(v) => setRateForm({ ...rateForm, notes: v })} />
          <Button type="submit" disabled={!rateForm.sector.trim() || !rateForm.ratePct}>Enregistrer</Button>
        </form>
      </Modal>
    </>
  );
}
