// Ventes et commissions vendeurs — suivi des ventes, montants bruts,
// commissions et montants nets dus aux vendeurs. La sous-rubrique « Barèmes
// des commissions » centralise le barème officiel par secteur, catégorie et
// sous-catégorie ; aucun taux n'est inventé tant que le barème officiel n'est
// pas fourni.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, Eye, Percent, Plus, Trash2, Upload } from 'lucide-react';
import { ApiError } from '../../api/client';
import { catalogApi, financeApi, productsApi, type CatalogNode, type ProductSale } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDate, formatDateTime } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentSpinner, StatusPill } from '../agent-centre-appel/agent-ui';
import {
  asList,
  FinanceBadges,
  FinanceFilters,
  FinancePageHead,
  formatAmountRange,
  formatCommissionRange,
  money,
  statusLabel,
  text,
  toCommissionRate,
  type CommissionRate,
  type FinanceBadgeItem,
} from './finance-shared';
import '../../features/operations-manager/operations-manager.css';

const STATUS_OPTIONS = ['completed', 'pending', 'cancelled'];

const EMPTY_FORM = {
  id: 0,
  sector: '',
  category: '',
  subcategory: '',
  ratePct: '',
  minAmount: '',
  maxAmount: '',
  notes: '',
  status: 'active' as 'active' | 'inactive',
};

export function FinanceSalesPage() {
  const { can } = useAuth();
  const [sales, setSales] = useState<ProductSale[]>([]);
  const [rates, setRates] = useState<CommissionRate[]>([]);
  const [draftRates, setDraftRates] = useState<CommissionRate[]>([]);
  const [deletedRateIds, setDeletedRateIds] = useState<number[]>([]);

  useEffect(() => {
    setDraftRates(rates.map((rate) => ({ ...rate })));
    setDeletedRateIds([]);
  }, [rates]);
  const [sectors, setSectors] = useState<CatalogNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [period, setPeriod] = useState('all');
  const [detail, setDetail] = useState<ProductSale | null>(null);
  const [ratesView, setRatesView] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importVendeurRows, setImportVendeurRows] = useState<{ category: string; ratePct: string; notes: string }[]>([
    { category: '', ratePct: '', notes: '' },
  ]);
  const [importPrestataireRows, setImportPrestataireRows] = useState<{ category: string; ratePct: string; notes: string }[]>([
    { category: '', ratePct: '', notes: '' },
  ]);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [baremeCategory, setBaremeCategory] = useState<'all' | 'prestataires' | 'vendeurs'>('all');
  const [baremeSearch, setBaremeSearch] = useState('');
  const [baremeStatus, setBaremeStatus] = useState('');
  const [importTarget, setImportTarget] = useState<'both' | 'vendeurs' | 'prestataires'>('both');

  const [rateOpen, setRateOpen] = useState(false);
  const [rateError, setRateError] = useState('');
  const [rateForm, setRateForm] = useState(EMPTY_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [saleRes, rateRes, sectorRes] = await Promise.all([
        productsApi.sales().catch(() => []),
        financeApi.commissionRates().catch(() => []),
        catalogApi.sectors().catch(() => []),
      ]);
      setSales(Array.isArray(saleRes) ? saleRes : []);
      setRates(Array.isArray(rateRes) ? rateRes.map(toCommissionRate) : []);
      setSectors(Array.isArray(sectorRes) ? sectorRes : []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Ventes et commissions indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // Ne pas rafraîchir pendant la saisie du barème : un rechargement
    // automatique écraserait les lignes en cours de modification.
    const timer = window.setInterval(() => {
      if (!ratesView) void load();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [load, ratesView]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const cutoff = useMemo(() => {
    if (period === 'all') return null;
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (Number(period) - 1));
    return date;
  }, [period]);

  const visible = useMemo(() => {
    const needle = appliedSearch.trim().toLowerCase();
    return sales.filter((sale) => {
      if (status && sale.status !== status) return false;
      if (cutoff && new Date(sale.soldAt) < cutoff) return false;
      if (!needle) return true;
      return `${sale.publicId} ${sale.productName} ${sale.sellerName} ${sale.buyerName}`
        .toLowerCase()
        .includes(needle);
    });
  }, [sales, status, cutoff, appliedSearch]);

  const totals = useMemo(
    () =>
      sales.reduce(
        (acc, sale) => ({
          gross: acc.gross + Number(sale.saleAmountFcfa ?? 0),
          commission: acc.commission + Number(sale.commissionAmountFcfa ?? 0),
          net: acc.net + Number(sale.netSellerFcfa ?? 0),
          paid: acc.paid + (sale.status === 'completed' ? 1 : 0),
          completedCommission:
            acc.completedCommission +
            (sale.status === 'completed' ? Number(sale.commissionAmountFcfa ?? 0) : 0),
        }),
        { gross: 0, commission: 0, net: 0, paid: 0, completedCommission: 0 },
      ),
    [sales],
  );

  const badges: FinanceBadgeItem[] = [
    { key: 'sales', label: 'Ventes enregistrées', value: sales.length, tone: 'info' },
    { key: 'paid', label: 'Ventes payées', value: totals.paid, tone: 'success' },
    { key: 'commission', label: 'Commissions générées', value: money(totals.commission), tone: 'success' },
    { key: 'due', label: 'Commissions à reverser', value: money(totals.completedCommission), tone: 'warning' },
    { key: 'reversed', label: 'Commissions déjà reversées', value: money(0), tone: 'neutral' },
  ];

  /* ---------- Barème : sélection dépendante secteur → catégorie → sous-catégorie ---------- */
  const sectorNode = sectors.find((node) => node.name === rateForm.sector);
  const categoryOptions = sectorNode?.children ?? [];
  const categoryNode = categoryOptions.find((node) => node.name === rateForm.category);
  const subcategoryOptions = categoryNode?.children ?? [];

  const resetForm = () => {
    setRateForm(EMPTY_FORM);
    setRateError('');
  };

  const saveRate = async (event: React.FormEvent) => {
    event.preventDefault();
    setRateError('');
    if (!rateForm.sector.trim() || !rateForm.category.trim() || !rateForm.ratePct) {
      setRateError('Le secteur, la catégorie et le taux de commission sont obligatoires.');
      return;
    }
    const payload = {
      sector: rateForm.sector.trim(),
      category: rateForm.category.trim() || null,
      subcategory: rateForm.subcategory.trim() || null,
      ratePct: Number(rateForm.ratePct),
      minAmount: rateForm.minAmount ? Number(rateForm.minAmount) : null,
      maxAmount: rateForm.maxAmount ? Number(rateForm.maxAmount) : null,
      notes: rateForm.notes.trim() || null,
      status: rateForm.status,
    };
    try {
      if (rateForm.id) await financeApi.updateCommissionRate(rateForm.id, payload);
      else await financeApi.createCommissionRate(payload);
      setRateOpen(false);
      resetForm();
      setNotice(rateForm.id ? 'Ligne du barème modifiée.' : 'Ligne du barème enregistrée.');
      await load();
    } catch (err) {
      setRateError(err instanceof ApiError ? err.message : 'Enregistrement refusé.');
    }
  };

  const removeRate = async (rate: CommissionRate) => {
    setError('');
    setNotice('');
    try {
      await financeApi.deleteCommissionRate(rate.id);
      setNotice('Ligne du barème supprimée.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression refusée.');
    }
  };

  const editRate = (rate: CommissionRate) => {
    setRateForm({
      id: rate.id,
      sector: rate.sector,
      category: rate.category ?? '',
      subcategory: rate.subcategory ?? '',
      ratePct: String(rate.ratePct),
      minAmount: rate.minAmount != null ? String(rate.minAmount) : '',
      maxAmount: rate.maxAmount != null ? String(rate.maxAmount) : '',
      notes: rate.notes ?? '',
      status: rate.status === 'inactive' ? 'inactive' : 'active',
    });
    setRateError('');
    setRateOpen(true);
  };

  const handleImportFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;
    const sector = baremeCategory === 'prestataires' ? 'Prestataires' : 'Vendeurs';
    setImportFile(file);
    setDraftRates((prev) => [
      ...prev,
      {
        id: 0,
        sector,
        category: '',
        subcategory: file.name.replace(/\.[^.]+$/, ''),
        ratePct: 0,
        minAmount: null,
        maxAmount: null,
        notes: `Importé depuis ${file.name}`,
        status: 'active',
      },
    ]);
    setNotice('Document importé. Vérifiez et complétez le tableau, puis cliquez sur Enregistrer.');
  };

  const downloadCsv = (filename: string, rows: CommissionRate[]) => {
    const header = ['Secteur', 'Catégorie', 'Sous-catégorie', 'Taux de commission (%)', 'Montant minimum', 'Montant maximum', 'Conditions', 'Statut'];
    const lines = [header.join(';')];
    for (const rate of rows) {
      lines.push(
        [
          rate.sector,
          rate.category ?? '',
          rate.subcategory ?? '',
          String(rate.ratePct),
          rate.minAmount != null ? String(rate.minAmount) : '',
          rate.maxAmount != null ? String(rate.maxAmount) : '',
          (rate.notes ?? '').replace(/\n/g, ' '),
          rate.status ?? 'active',
        ]
          .map((value) => `"${String(value).replace(/"/g, '""')}"`)
          .join(';'),
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const downloadTemplate = (category: 'vendeurs' | 'prestataires') => {
    const label = category === 'vendeurs' ? 'Vendeurs' : 'Prestataires';
    const csv = [
      'Secteur,Catégorie,Sous-catégorie,Taux de commission (%),Montant minimum,Montant maximum,Conditions',
      `${label},Catégorie exemple,Sous-catégorie exemple,10,0,,Conditions particulières`,
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `modele-bareme-${category}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const saveDraftRates = async () => {
    setError('');
    setNotice('');
    try {
      for (const id of deletedRateIds) {
        await financeApi.deleteCommissionRate(id);
      }
      for (const row of draftRates) {
        const isEmpty = !row.category?.trim() && !row.subcategory?.trim() && !row.notes?.trim() && Number(row.ratePct ?? 0) === 0;
        if (isEmpty) continue;
        const payload = {
          sector: row.sector,
          category: row.category?.trim() || null,
          subcategory: row.subcategory?.trim() || null,
          ratePct: Number(row.ratePct ?? 0),
          minAmount: row.minAmount ?? null,
          maxAmount: row.maxAmount ?? null,
          notes: row.notes?.trim() || null,
          status: row.status ?? 'active',
        };
        if (row.id > 0) await financeApi.updateCommissionRate(row.id, payload);
        else await financeApi.createCommissionRate(payload);
      }
      setDeletedRateIds([]);
      setNotice('Barème enregistré.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement refusé.');
    }
  };

  const addDraftRow = () => {
    const sector = baremeCategory === 'prestataires' ? 'Prestataires' : 'Vendeurs';
    setDraftRates((prev) => [
      ...prev,
      { id: 0, sector, category: '', subcategory: null, ratePct: 0, minAmount: null, maxAmount: null, notes: null, status: 'active' },
    ]);
  };

  const removeDraftRow = (index: number) => {
    setDraftRates((prev) => {
      const row = prev[index];
      if (row?.id) setDeletedRateIds((ids) => [...ids, row.id]);
      return prev.filter((_, i) => i !== index);
    });
  };

  const filteredRates = (items: CommissionRate[]) => {
    const needle = baremeSearch.trim().toLowerCase();
    return items.filter((rate) => {
      if (baremeStatus && (rate.status ?? 'active') !== baremeStatus) return false;
      if (!needle) return true;
      return `${rate.sector} ${rate.category ?? ''} ${rate.subcategory ?? ''} ${rate.notes ?? ''}`.toLowerCase().includes(needle);
    });
  };

  /* ---------------------------- Sous-rubrique barèmes ---------------------------- */
  if (ratesView) {
    return (
      <>
        <div className="fin-subhead" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
          <button
            type="button"
            className="cp-btn cp-btn--secondary cp-btn--sm"
            onClick={() => {
              if (baremeCategory === 'all') {
                setRatesView(false);
                setBaremeCategory('all');
                setBaremeSearch('');
                setBaremeStatus('');
              } else {
                setBaremeCategory('all');
                setBaremeSearch('');
                setBaremeStatus('');
              }
            }}
          >
            <ArrowLeft size={15} /> {baremeCategory === 'all' ? 'Retour' : 'Retour aux barèmes'}
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h1 style={{ margin: 0 }}>
              {baremeCategory === 'all'
                ? 'Barèmes des commissions'
                : baremeCategory === 'prestataires'
                ? 'Barème des prestataires'
                : 'Barème des vendeurs'}
            </h1>
            {baremeCategory === 'all' ? (
              <p style={{ margin: 0 }}>
                Sélectionnez une catégorie pour consulter, saisir, modifier ou supprimer ses lignes de barème.
              </p>
            ) : null}
          </div>
          {baremeCategory === 'all' ? null : can('commission.manage') ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => importInputRef.current?.click()}>
                <Upload size={14} /> Importer un barème
              </button>
              <input ref={importInputRef} type="file" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={handleImportFile} />
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void financeApi.commissionRateModelPdf(baremeCategory)}>
                <Download size={14} /> Télécharger le modèle
              </button>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => { void (async () => { const url = await financeApi.commissionRateModelUrl(baremeCategory); window.open(url, '_blank'); })(); }}>
                <Eye size={14} /> Consulter le PDF
              </button>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={addDraftRow}>
                <Plus size={14} /> Ajouter une ligne
              </button>
              {can('commission.manage') ? (
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void saveDraftRates()}>
                  Enregistrer
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
        {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

        {loading ? <AgentSpinner label="Chargement du barème…" /> : null}
        {!loading && baremeCategory === 'all' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12, marginTop: 8 }}>
            <div className="cp-card" style={{ padding: 16 }}>
              <h3 style={{ marginTop: 0 }}>Prestataires</h3>
              <p className="cp-hint">{rates.filter((r) => r.sector === 'Prestataires').length} barème(s) enregistré(s).</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setBaremeCategory('prestataires')}>
                  Consulter
                </button>
              </div>
            </div>
            <div className="cp-card" style={{ padding: 16 }}>
              <h3 style={{ marginTop: 0 }}>Vendeurs</h3>
              <p className="cp-hint">{rates.filter((r) => r.sector === 'Vendeurs').length} barème(s) enregistré(s).</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setBaremeCategory('vendeurs')}>
                  Consulter
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {!loading && baremeCategory !== 'all' ? (
          <>
            <FinanceFilters
              search={baremeSearch}
              onSearch={setBaremeSearch}
              onApply={() => setBaremeSearch(baremeSearch)}
              onReset={() => { setBaremeSearch(''); setBaremeStatus(''); }}
              placeholder="Catégorie, sous-catégorie, conditions…"
            >
              <label className="cp-field">
                <span>Statut</span>
                <select className="cp-select" value={baremeStatus} onChange={(e) => setBaremeStatus(e.target.value)}>
                  <option value="">Tous</option>
                  <option value="active">Actif</option>
                  <option value="inactive">Inactif</option>
                </select>
              </label>
            </FinanceFilters>

            {(() => {
              const isProvider = baremeCategory === 'prestataires';
              const items = draftRates.filter((r) => r.sector === (isProvider ? 'Prestataires' : 'Vendeurs'));
              const visible = filteredRates(items);
              if (items.length === 0) {
                return (
                  <AgentEmpty
                    title={isProvider ? 'Aucun barème prestataire enregistré' : 'Aucun barème vendeur enregistré'}
                    hint="Utilisez « Ajouter une ligne » pour saisir manuellement le barème."
                  />
                );
              }
              if (visible.length === 0) return <AgentNoResult />;
              return (
                <div className="cp-table-wrap" style={{ overflowX: 'hidden' }}>
                  <table className="cp-table ops-table" style={{ fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th>N°</th>
                        <th>{isProvider ? 'Secteur' : "Secteur d'activité"}</th>
                        <th>{isProvider ? 'Sous-catégorie' : 'Catégorie de produits ou services'}</th>
                        <th>{isProvider ? 'Montant ou tranche de montant' : 'Montant ou tranche de vente'}</th>
                        <th>Taux de commission</th>
                        {isProvider ? null : <th>Commission correspondante</th>}
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((rate, visibleIndex) => {
                        const idx = draftRates.indexOf(rate);
                        const updateRow = (patch: Partial<CommissionRate>) => {
                          if (idx < 0) return;
                          const next = [...draftRates];
                          next[idx] = { ...next[idx], ...patch };
                          setDraftRates(next);
                        };
                        return (
                        <tr key={`${rate.id}-${visibleIndex}`}>
                          <td data-label="N°">{visibleIndex + 1}</td>
                          <td data-label={isProvider ? 'Secteur' : "Secteur d'activité"}>
                            <input
                              className="cp-input"
                              style={{ maxWidth: 150 }}
                              value={rate.category ?? ''}
                              placeholder={isProvider ? 'Secteur' : "Secteur d'activité"}
                              onChange={(e) => updateRow({ category: e.target.value })}
                            />
                          </td>
                          <td data-label={isProvider ? 'Sous-catégorie' : 'Catégorie de produits ou services'}>
                            <input
                              className="cp-input"
                              style={{ maxWidth: 150 }}
                              value={rate.subcategory ?? ''}
                              placeholder={isProvider ? 'Sous-catégorie' : 'Catégorie de produits ou services'}
                              onChange={(e) => updateRow({ subcategory: e.target.value })}
                            />
                          </td>
                          <td data-label={isProvider ? 'Montant ou tranche de montant' : 'Montant ou tranche de vente'}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <input
                                className="cp-input"
                                type="number"
                                min={0}
                                style={{ width: 70 }}
                                placeholder="De"
                                value={rate.minAmount ?? ''}
                                onChange={(e) => updateRow({ minAmount: e.target.value === '' ? null : Number(e.target.value) })}
                              />
                              <span>—</span>
                              <input
                                className="cp-input"
                                type="number"
                                min={0}
                                style={{ width: 70 }}
                                placeholder="À"
                                value={rate.maxAmount ?? ''}
                                onChange={(e) => updateRow({ maxAmount: e.target.value === '' ? null : Number(e.target.value) })}
                              />
                            </div>
                            <small className="cp-hint">{formatAmountRange(rate.minAmount, rate.maxAmount)}</small>
                          </td>
                          <td data-label="Taux de commission">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <input
                                className="cp-input"
                                type="number"
                                min={0}
                                max={100}
                                step="0.01"
                                style={{ width: 70 }}
                                value={rate.ratePct}
                                onChange={(e) => updateRow({ ratePct: Number(e.target.value) })}
                              />
                              <span>%</span>
                            </div>
                          </td>
                          {isProvider ? null : (
                            <td data-label="Commission correspondante">
                              <span className="money">
                                {formatCommissionRange(rate.minAmount, rate.maxAmount, rate.ratePct)}
                              </span>
                            </td>
                          )}
                          <td data-label="Actions">
                            <div className="row-actions">
                              {can('commission.manage') ? (
                                <button type="button" className="cp-icon-btn" title="Supprimer" aria-label="Supprimer" style={{ color: '#dc2626' }} onClick={() => removeDraftRow(idx)}>
                                  <Trash2 size={14} />
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </>
        ) : null}

        {!loading && rates.length === 0 && baremeCategory === 'all' ? (
          <AgentEmpty
            title="Aucun barème enregistré"
            hint="La structure est prête à accueillir le barème officiel dès réception."
          />
        ) : null}

        {rateOpen ? (
          <div className="cp-modal-backdrop" role="presentation" onClick={() => setRateOpen(false)}>
            <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Taux de barème" onClick={(event) => event.stopPropagation()}>
              <div className="cp-modal__head">
                <div>
                  <h2>{rateForm.id ? 'Modifier un taux de barème' : 'Ajouter un taux de barème'}</h2>
                  <small>Les listes dépendent du choix précédent : secteur, puis catégorie, puis sous-catégorie.</small>
                </div>
                <button type="button" className="cp-modal__close" onClick={() => setRateOpen(false)} aria-label="Fermer">×</button>
              </div>
              <div className="cp-modal__body">
                {rateError ? <div className="cp-alert cp-alert--error">{rateError}</div> : null}
                <form onSubmit={saveRate}>
                  <label className="cp-field">
                    <span>Secteur d’activité</span>
                    <select
                      className="cp-select"
                      value={rateForm.sector}
                      onChange={(event) => setRateForm({ ...rateForm, sector: event.target.value, category: '', subcategory: '' })}
                      required
                    >
                      <option value="">Choisir un secteur</option>
                      {sectors.map((node) => (
                        <option key={node.id} value={node.name}>{node.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="cp-field">
                    <span>Catégorie correspondante</span>
                    <select
                      className="cp-select"
                      value={rateForm.category}
                      onChange={(event) => setRateForm({ ...rateForm, category: event.target.value, subcategory: '' })}
                      disabled={!sectorNode}
                      required
                    >
                      <option value="">Choisir une catégorie</option>
                      {categoryOptions.map((node) => (
                        <option key={node.id} value={node.name}>{node.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="cp-field">
                    <span>Sous-catégorie concernée</span>
                    <select
                      className="cp-select"
                      value={rateForm.subcategory}
                      onChange={(event) => setRateForm({ ...rateForm, subcategory: event.target.value })}
                      disabled={!categoryNode}
                    >
                      <option value="">Toutes les sous-catégories</option>
                      {subcategoryOptions.map((node) => (
                        <option key={node.id} value={node.name}>{node.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="cp-field">
                    <span>Taux de commission (%)</span>
                    <input
                      className="cp-input"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={rateForm.ratePct}
                      onChange={(event) => setRateForm({ ...rateForm, ratePct: event.target.value })}
                      required
                    />
                  </label>
                  <div className="fin-form-row">
                    <label className="cp-field">
                      <span>Tranche : montant minimum (FCFA)</span>
                      <input className="cp-input" type="number" min={0} value={rateForm.minAmount} onChange={(event) => setRateForm({ ...rateForm, minAmount: event.target.value })} />
                    </label>
                    <label className="cp-field">
                      <span>Tranche : montant maximum (FCFA)</span>
                      <input className="cp-input" type="number" min={0} value={rateForm.maxAmount} onChange={(event) => setRateForm({ ...rateForm, maxAmount: event.target.value })} />
                    </label>
                  </div>
                  <label className="cp-field">
                    <span>Conditions d’application</span>
                    <input className="cp-input" value={rateForm.notes} onChange={(event) => setRateForm({ ...rateForm, notes: event.target.value })} placeholder="Conditions particulières, mention du barème officiel…" />
                  </label>
                  <label className="cp-field">
                    <span>Statut</span>
                    <select className="cp-select" value={rateForm.status} onChange={(event) => setRateForm({ ...rateForm, status: event.target.value as 'active' | 'inactive' })}>
                      <option value="active">Actif</option>
                      <option value="inactive">Inactif</option>
                    </select>
                  </label>
                  <div className="row-actions" style={{ marginTop: 12 }}>
                    <button type="submit" className="cp-btn cp-btn--primary cp-btn--sm">
                      Enregistrer
                    </button>
                    <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setRateOpen(false); resetForm(); }}>
                      Annuler
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        ) : null}

      </>
    );
  }

  /* ------------------------- Ventes et commissions ------------------------- */
  return (
    <>
      <FinancePageHead
        title="Ventes et commissions"
        subtitle="Ventes enregistrées, montants bruts, commissions par secteur et sous-catégorie, et montants nets dus aux vendeurs."
        actions={
          <>
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setRatesView(true)}>
              <Percent size={14} /> Barèmes des commissions
            </button>
          </>
        }
      />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <FinanceBadges items={badges} ariaLabel="Indicateurs des ventes et commissions" />

      <FinanceFilters
        search={search}
        onSearch={setSearch}
        onApply={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
          setStatus('');
          setPeriod('all');
        }}
        placeholder="Référence, produit, vendeur, acheteur…"
      >
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Tous les statuts</option>
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>{statusLabel(option)}</option>
            ))}
          </select>
        </label>
        <label className="cp-field">
          <span>Période</span>
          <select className="cp-select" value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="all">Toutes les périodes</option>
            <option value="7">7 derniers jours</option>
            <option value="30">30 derniers jours</option>
            <option value="90">90 derniers jours</option>
          </select>
        </label>
      </FinanceFilters>

      {loading ? <AgentSpinner label="Chargement des ventes…" /> : null}
      {!loading && sales.length === 0 ? (
        <AgentEmpty title="Aucune vente enregistrée" hint="Les ventes issues de la mise en relation apparaîtront ici." />
      ) : null}
      {!loading && sales.length > 0 && visible.length === 0 ? <AgentNoResult /> : null}

      {!loading && visible.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table ops-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Vendeur</th>
                <th>Acheteur</th>
                <th>Produit ou service</th>
                <th>Secteur et sous-secteur</th>
                <th>Montant de la vente</th>
                <th>Taux</th>
                <th>Commission</th>
                <th>Net vendeur</th>
                <th>Date</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((sale) => (
                <tr key={sale.publicId}>
                  <td className="is-strong" data-label="Référence">{sale.publicId}</td>
                  <td data-label="Vendeur">{sale.sellerName}</td>
                  <td className="is-muted" data-label="Acheteur">{sale.buyerName}</td>
                  <td data-label="Produit ou service">{sale.productName}</td>
                  <td className="is-muted" data-label="Secteur et sous-secteur">
                    {[sale.parentCategoryName, sale.categoryName].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td data-label="Montant de la vente">{money(sale.saleAmountFcfa)}</td>
                  <td className="is-muted" data-label="Taux">{`${Number(sale.commissionRatePct ?? 0)} %`}</td>
                  <td data-label="Commission">{money(sale.commissionAmountFcfa)}</td>
                  <td data-label="Net vendeur">{money(sale.netSellerFcfa)}</td>
                  <td className="is-muted" data-label="Date">{formatDate(sale.soldAt)}</td>
                  <td data-label="Statut"><StatusPill status={sale.status} label={statusLabel(sale.status)} /></td>
                  <td data-label="Actions">
                    <div className="row-actions">
                      <button
                        type="button"
                        className="cp-icon-btn"
                        title="Consulter la vente"
                        aria-label="Consulter la vente"
                        onClick={() => setDetail(sale)}
                      >
                        <Eye size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {detail ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setDetail(null)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Détail de la vente" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2>Vente {detail.publicId}</h2><small>{formatDateTime(detail.soldAt)}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setDetail(null)} aria-label="Fermer">×</button>
            </div>
            <div className="cp-modal__body">
              <ul className="kv-list">
                <li><span>Produit</span><strong>{detail.productName}</strong></li>
                <li><span>Vendeur</span><strong>{detail.sellerName}</strong></li>
                <li><span>Acheteur</span><strong>{detail.buyerName}</strong></li>
                <li><span>Secteur et sous-secteur</span><strong>{[detail.parentCategoryName, detail.categoryName].filter(Boolean).join(' · ') || '—'}</strong></li>
                <li><span>Montant brut</span><strong>{money(detail.saleAmountFcfa)}</strong></li>
                <li><span>Taux de commission</span><strong>{`${Number(detail.commissionRatePct ?? 0)} %`}</strong></li>
                <li><span>Commission</span><strong>{money(detail.commissionAmountFcfa)}</strong></li>
                <li><span>Net vendeur</span><strong>{money(detail.netSellerFcfa)}</strong></li>
                <li><span>Statut</span><strong>{statusLabel(detail.status)}</strong></li>
              </ul>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
