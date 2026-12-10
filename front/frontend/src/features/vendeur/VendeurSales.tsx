// Mes ventes — suivi des ventes réalisées pour les produits du vendeur.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/client';
import { productsApi, financeApi, type ProductSale } from '../../api/endpoints';
import { formatDateTime, formatFcfa } from '../../common/format';
import { Alert, Empty, PageHeader, Spinner } from '../../components/ui';
import { Download, RotateCcw, Search } from 'lucide-react';

export function VendeurSales() {
  const [sales, setSales] = useState<ProductSale[]>([]);
  const [rates, setRates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<ProductSale | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, rateRes] = await Promise.all([
        productsApi.sales(),
        financeApi.commissionRates().catch(() => []),
      ]);
      setSales(Array.isArray(res) ? res : []);
      setRates(Array.isArray(rateRes) ? rateRes : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Ventes indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase();
    return sales.filter((s) => {
      if (status && s.status !== status) return false;
      if (!needle) return true;
      return [s.productName, s.buyerName, s.publicId, s.categoryName ?? '', s.parentCategoryName ?? ''].some((v) => v.toLowerCase().includes(needle));
    });
  }, [sales, searchTerm, status]);

  const resetFilters = () => {
    setQ('');
    setSearchTerm('');
    setStatus('');
  };

  const total = sales.length;
  const month = new Date().getMonth();
  const monthSales = sales.filter((s) => new Date(s.soldAt).getMonth() === month).length;
  const gross = sales.reduce((sum, s) => sum + s.saleAmountFcfa, 0);
  const commission = sales.reduce((sum, s) => sum + s.commissionAmountFcfa, 0);
  const net = gross - commission;
  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; count: number; amount: number }>();
    for (const s of sales) {
      const key = s.productPublicId ?? s.productName;
      const cur = map.get(key) ?? { name: s.productName, count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += s.saleAmountFcfa;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count).slice(0, 5);
  }, [sales]);

  return (
    <>
      <PageHeader title="Mes ventes" subtitle="Ventes enregistrées pour vos produits. Les commissions sont définies par le responsable des opérations et la finance.">
        <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => window.print()}>
          <Download size={15} /> Exporter en PDF
        </button>
      </PageHeader>
      {error ? <Alert kind="error">{error}</Alert> : null}

      <div className="stat-grid">
        <div className="stat"><span className="stat__value">{total}</span><span className="stat__label">Ventes totales</span></div>
        <div className="stat"><span className="stat__value">{monthSales}</span><span className="stat__label">Ventes du mois</span></div>
        <div className="stat"><span className="stat__value">{formatFcfa(gross)}</span><span className="stat__label">Chiffre d'affaires brut</span></div>
        <div className="stat"><span className="stat__value">{formatFcfa(commission)}</span><span className="stat__label">Commissions prélevées</span></div>
        <div className="stat"><span className="stat__value">{formatFcfa(net)}</span><span className="stat__label">Montant net</span></div>
      </div>

      {topProducts.length > 0 ? (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2 className="panel__title">Produits les plus vendus</h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {topProducts.map((p) => (
              <li key={p.name} style={{ marginBottom: 4 }}>
                {p.name} — {p.count} vente(s), {formatFcfa(p.amount)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="ops-filters">
        <div className="ops-filters__row">
          <label className="cp-field ops-filter-search">
            <span>Nom, acheteur ou référence</span>
            <div className="ops-search-line">
              <div className="cp-search">
                <Search size={15} />
                <input
                  className="cp-input"
                  placeholder="Rechercher une vente…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') setSearchTerm(q.trim()); }}
                />
              </div>
              <button
                type="button"
                className="cp-btn cp-btn--primary cp-btn--sm"
                onClick={() => setSearchTerm(q.trim())}
              >
                <Search size={14} /> Rechercher
              </button>
              <button
                type="button"
                className="cp-btn cp-btn--secondary cp-btn--sm"
                onClick={resetFilters}
              >
                <RotateCcw size={13} /> Réinitialiser
              </button>
            </div>
          </label>
          <label className="cp-field" style={{ flex: '0 0 150px', minWidth: 120 }}>
            <span>Statut</span>
            <select className="cp-select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Tous les statuts</option>
              <option value="confirmed">Confirmée</option>
              <option value="cancelled">Annulée</option>
            </select>
          </label>
        </div>
      </div>

      {loading ? <Spinner label="Chargement des ventes…" /> : filtered.length === 0 ? (
        <Empty>Aucune vente enregistrée pour le moment.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Produit</th>
                <th>Acheteur</th>
                <th>Montant total</th>
                <th>Commission</th>
                <th>Montant net</th>
                <th>Date</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.publicId}>
                  <td>{s.publicId}</td>
                  <td>{s.productName}</td>
                  <td>{s.buyerName}</td>
                  <td>{formatFcfa(s.saleAmountFcfa)}</td>
                  <td>{formatFcfa(s.commissionAmountFcfa)} ({s.commissionRatePct}%)</td>
                  <td>{formatFcfa(s.netSellerFcfa)}</td>
                  <td>{formatDateTime(s.soldAt)}</td>
                  <td><button type="button" className="btn btn--ghost btn--sm" onClick={() => setSelected(s)}>Détails</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rates.length > 0 ? (
        <div className="card" style={{ marginTop: 16 }}>
          <h2 className="panel__title">Barème de commission applicable (lecture seule)</h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Secteur</th><th>Taux</th><th>Statut</th></tr></thead>
              <tbody>
                {rates.map((r: any, i: number) => (
                  <tr key={i}>
                    <td>{r.sector ?? r.name ?? '—'}</td>
                    <td>{r.ratePct ?? r.rate ?? '—'}%</td>
                    <td>{r.status ?? 'actif'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {selected ? (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Détail de la vente</h3>
            <p><strong>Référence :</strong> {selected.publicId}</p>
            <p><strong>Produit :</strong> {selected.productName}</p>
            <p><strong>Acheteur :</strong> {selected.buyerName} {selected.buyerPhone ? `(${selected.buyerPhone})` : ''}</p>
            <p><strong>Catégorie :</strong> {selected.parentCategoryName ? `${selected.parentCategoryName} / ` : ''}{selected.categoryName ?? '—'}</p>
            <p><strong>Montant total :</strong> {formatFcfa(selected.saleAmountFcfa)}</p>
            <p><strong>Commission :</strong> {formatFcfa(selected.commissionAmountFcfa)} ({selected.commissionRatePct}%)</p>
            <p><strong>Montant net :</strong> {formatFcfa(selected.netSellerFcfa)}</p>
            <p><strong>Statut :</strong> {selected.status}</p>
            <p><strong>Date :</strong> {formatDateTime(selected.soldAt)}</p>
            <button type="button" className="btn btn--secondary" onClick={() => setSelected(null)}>Fermer</button>
          </div>
        </div>
      ) : null}
    </>
  );
}