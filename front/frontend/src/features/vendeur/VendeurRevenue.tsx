// Revenus et reversements — suivi financier du vendeur.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { financeApi, productsApi, type ProductSale } from '../../api/endpoints';
import { formatDateTime, formatFcfa } from '../../common/format';
import { Alert, Empty, PageHeader, Spinner } from '../../components/ui';

export function VendeurRevenue() {
  const [sales, setSales] = useState<ProductSale[]>([]);
  const [rates, setRates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, rateRes] = await Promise.all([productsApi.sales(), financeApi.commissionRates().catch(() => [])]);
      setSales(Array.isArray(res) ? res : []);
      setRates(Array.isArray(rateRes) ? rateRes : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Revenus indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const gross = sales.reduce((sum, s) => sum + s.saleAmountFcfa, 0);
  const commission = sales.reduce((sum, s) => sum + s.commissionAmountFcfa, 0);
  const net = gross - commission;
  const confirmed = sales.filter((s) => s.status === 'confirmed');
  const confirmedGross = confirmed.reduce((sum, s) => sum + s.saleAmountFcfa, 0);
  const confirmedCommission = confirmed.reduce((sum, s) => sum + s.commissionAmountFcfa, 0);
  const confirmedNet = confirmedGross - confirmedCommission;

  return (
    <>
      <PageHeader title="Revenus et reversements" subtitle="Données issues des ventes enregistrées. Les taux de commission sont définis par la finance (lecture seule)." />
      {error ? <Alert kind="error">{error}</Alert> : null}

      <h2 className="panel__title">Synthèse financière</h2>
      <div className="stat-grid">
        <div className="stat"><span className="stat__value">{formatFcfa(gross)}</span><span className="stat__label">Chiffre d'affaires</span></div>
        <div className="stat"><span className="stat__value">{sales.length}</span><span className="stat__label">Nombre de ventes</span></div>
        <div className="stat"><span className="stat__value">{formatFcfa(commission)}</span><span className="stat__label">Commissions prélevées</span></div>
        <div className="stat"><span className="stat__value">{formatFcfa(net)}</span><span className="stat__label">Revenu net</span></div>
        <div className="stat"><span className="stat__value">{formatFcfa(confirmedNet)}</span><span className="stat__label">Net confirmé</span></div>
      </div>

      <h2 className="panel__title" style={{ marginTop: 16 }}>Détails des commissions</h2>
      {loading ? <Spinner label="Chargement des revenus…" /> : sales.length === 0 ? (
        <Empty>Aucune vente enregistrée pour le moment.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Date</th>
                <th>Montant brut</th>
                <th>Commission</th>
                <th>Taux</th>
                <th>Montant net</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((s) => (
                <tr key={s.publicId}>
                  <td>{s.publicId}</td>
                  <td>{formatDateTime(s.soldAt)}</td>
                  <td>{formatFcfa(s.saleAmountFcfa)}</td>
                  <td>{formatFcfa(s.commissionAmountFcfa)}</td>
                  <td>{s.commissionRatePct}%</td>
                  <td>{formatFcfa(s.netSellerFcfa)}</td>
                  <td>{s.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="panel__title" style={{ marginTop: 16 }}>Historique des reversements</h2>
      <Empty>Aucun reversement enregistré pour le moment. Les reversements sont traités par le responsable financier.</Empty>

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
    </>
  );
}