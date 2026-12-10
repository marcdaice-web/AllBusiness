// Commissions et ventes — vue centralisée (lecture seule) des informations
// enregistrées par l'administrateur et le responsable des opérations.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/client';
import { productsApi, paymentsApi, financeApi, adsApi, type ProductSale, type ProductOrder, type AdPricingOption, type PaymentItem } from '../../api/endpoints';
import { formatFcfa, formatDateTime } from '../../common/format';
import { Alert, Empty, PageHeader, Spinner } from '../../components/ui';

export function VendeurCommissions() {
  const [sales, setSales] = useState<ProductSale[]>([]);
  const [productOrders, setProductOrders] = useState<ProductOrder[]>([]);
  const [rates, setRates] = useState<any[]>([]);
  const [pricing, setPricing] = useState<AdPricingOption[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [instructions, setInstructions] = useState<{ mtnMoneyNumber: string; airtelMoneyNumber: string; instructions: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(true);
  const [error, setError] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'mtn_momo' | 'airtel_money'>('mtn_momo');
  const [externalReference, setExternalReference] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofBusy, setProofBusy] = useState(false);
  const [payBusy, setPayBusy] = useState(false);
  const [payMsg, setPayMsg] = useState('');

  const load = useCallback(async () => {
    setLoading((prev) => (sales.length === 0 && rates.length === 0 && pricing.length === 0 ? true : prev));
    setError('');
    try {
      const [saleRes, orderRes, rateRes, pricingRes, payRes, instrRes] = await Promise.all([
        productsApi.sales(),
        productsApi.orders().catch(() => []),
        financeApi.commissionRates().catch(() => []),
        adsApi.pricing().catch(() => ({ options: [] })),
        paymentsApi.list({ scope: 'own' }).catch(() => []),
        paymentsApi.instructions().catch(() => null),
      ]);
      setSales(Array.isArray(saleRes) ? saleRes : []);
      setProductOrders(Array.isArray(orderRes) ? orderRes : []);
      setRates(Array.isArray(rateRes) ? rateRes : []);
      setPricing(Array.isArray((pricingRes as any)?.options) ? (pricingRes as any).options : []);
      const payList = Array.isArray(payRes) ? payRes : Array.isArray((payRes as any)?.items) ? (payRes as any).items : [];
      setPayments(payList as PaymentItem[]);
      setInstructions(instrRes as any);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Données indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(false), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const timer = window.setInterval(() => { void load(); }, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const ordersCommissionDue = productOrders.reduce((sum, o) => sum + o.commissionAmountFcfa, 0);
  const ordersGross = productOrders.reduce((sum, o) => sum + o.totalAmountFcfa, 0);
  const gross = sales.reduce((sum, s) => sum + s.saleAmountFcfa, 0) + ordersGross;
  const commissionDue = sales.reduce((sum, s) => sum + s.commissionAmountFcfa, 0) + ordersCommissionDue;
  const validatedPayments = payments.filter((p) => p.status === 'confirmed');
  const pendingPayments = payments.filter((p) => p.status === 'pending' || p.status === 'initiated');
  const paidAmount = validatedPayments.reduce((sum, p) => sum + p.amount, 0);
  const remaining = Math.max(0, commissionDue - paidAmount);

  const vendeurRates = useMemo(() => rates.filter((r: any) => String(r.sector ?? '').toLowerCase().includes('vendeur')), [rates]);

  const declarePayment = async () => {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Indiquez un montant valide.');
      return;
    }
    setPayBusy(true);
    setPayMsg('');
    setError('');
    try {
      let proofFileId: string | undefined;
      if (proofFile) {
        setProofBusy(true);
        const uploaded = await productsApi.uploadImage(proofFile);
        setProofBusy(false);
        const url = uploaded?.imageUrl ?? '';
        const seg = url.split('/').pop();
        if (seg) proofFileId = seg;
      }
      await productsApi.declareCommissionPayment({
        amount: amt,
        method,
        externalReference: externalReference.trim() || undefined,
        proofFileId,
      });
      setPayMsg('Déclaration envoyée. Le responsable financier va vérifier la réception des fonds.');
      setAmount('');
      setExternalReference('');
      setProofFile(null);
      void load();
    } catch (err) {
      setProofBusy(false);
      setError(err instanceof ApiError ? err.message : 'Déclaration impossible.');
    } finally {
      setPayBusy(false);
    }
  };

  const officialNumber = method === 'mtn_momo' ? instructions?.mtnMoneyNumber : instructions?.airtelMoneyNumber;

  return (
    <>
      <PageHeader title="Commissions et ventes" subtitle="Vue centralisée des commissions et déclaration de paiement Mobile Money." />
      {error ? <Alert kind="error">{error}</Alert> : null}
      {payMsg ? <Alert kind="success">{payMsg}</Alert> : null}

      {notice ? (
        <div className="card" style={{ marginBottom: 16 }}>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
            <strong>Lecture seule :</strong> les taux de commission sont définis par le responsable des finances. Le vendeur déclare ses paiements ; la finance vérifie manuellement.
          </p>
        </div>
      ) : null}

      <div className="stat-grid">
        <div className="stat"><span className="stat__value">{sales.length + productOrders.length}</span><span className="stat__label">Ventes et commandes</span></div>
        <div className="stat"><span className="stat__value">{productOrders.length}</span><span className="stat__label">Commandes produits</span></div>
        <div className="stat"><span className="stat__value">{formatFcfa(commissionDue)}</span><span className="stat__label">Commissions dues</span></div>
        <div className="stat"><span className="stat__value">{pendingPayments.length}</span><span className="stat__label">Paiements en attente</span></div>
        <div className="stat"><span className="stat__value">{validatedPayments.length}</span><span className="stat__label">Commissions validées</span></div>
        <div className="stat"><span className="stat__value">{formatFcfa(remaining)}</span><span className="stat__label">Commissions restant à régler</span></div>
      </div>

      <div className="card" style={{ marginTop: 16, marginBottom: 16 }}>
        <h2 className="panel__title">Déclarer un paiement de commission</h2>
        <p className="card-note">Choisissez le numéro officiel ALL BUSINESS, effectuez le transfert depuis votre compte Mobile Money, puis déclarez le paiement.</p>
        <div style={{ display: 'grid', gap: 12, maxWidth: 520 }}>
          <label className="cp-field">
            <span>Montant (FCFA)</span>
            <input className="cp-input" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label className="cp-field">
            <span>Canal</span>
            <select className="cp-select" value={method} onChange={(e) => setMethod(e.target.value as 'mtn_momo' | 'airtel_money')}>
              <option value="mtn_momo">MTN Money</option>
              <option value="airtel_money">Airtel Money</option>
            </select>
          </label>
          <div className="card" style={{ padding: 8 }}>
            <strong>Numéro officiel :</strong> {officialNumber || '—'}
          </div>
          <label className="cp-field">
            <span>Référence de transaction (optionnel)</span>
            <input className="cp-input" value={externalReference} onChange={(e) => setExternalReference(e.target.value)} />
          </label>
          <label className="cp-field">
            <span>Preuve de paiement (capture d'écran, optionnel)</span>
            <input className="cp-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setProofFile(e.target.files?.[0] ?? null)} />
            {proofBusy ? <span className="cp-hint">Téléversement de la preuve…</span> : null}
          </label>
          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void declarePayment()} disabled={payBusy}>
            {payBusy ? 'Envoi…' : 'Déclarer le paiement'}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 32, marginTop: 16, alignItems: 'start' }}>
        <div>
          <h2 className="panel__title">Tarifs et durées de diffusion</h2>
          <p className="card-note" style={{ marginBottom: 8 }}>
            Grille tarifaire active définie par le responsable des finances (lecture seule).
          </p>
          {pricing.length === 0 ? (
            <Empty>Aucun tarif défini.</Empty>
          ) : (
            <div className="card" style={{ padding: 0, overflow: 'visible', display: 'inline-block', width: '38.5%' }}>
              <div className="table-wrap" style={{ margin: 0, overflowX: 'hidden' }}>
                <table className="data-table" style={{ marginBottom: 0, width: '100%', tableLayout: 'fixed', minWidth: 0 }}>
                  <thead>
                    <tr>
                      <th style={{ width: '45%', whiteSpace: 'nowrap', padding: '6px 4px' }}>Durée</th>
                      <th style={{ textAlign: 'right', whiteSpace: 'nowrap', padding: '6px 4px', width: '55%' }}>Montant (FCFA)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pricing
                      .slice()
                      .sort((a, b) => a.days - b.days)
                      .map((p, i) => (
                        <tr key={i}>
                          <td style={{ whiteSpace: 'nowrap', padding: '6px 4px', width: '45%' }}><strong>{p.days} jour{p.days > 1 ? 's' : ''}</strong></td>
                          <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap', padding: '6px 4px', width: '55%' }}>{formatFcfa(p.amountFcfa)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div>
          <h2 className="panel__title">Barème des vendeurs</h2>
          <p className="card-note" style={{ marginBottom: 8, fontSize: 12 }}>
            Barème défini par le responsable des finances (lecture seule).
          </p>
          {vendeurRates.length === 0 ? (
            <div style={{ marginTop: 24, minHeight: 80, display: 'flex', alignItems: 'center' }}>
              <Empty>Aucun barème défini.</Empty>
            </div>
          ) : (
            <div className="card" style={{ padding: 0, overflow: 'hidden', display: 'inline-block', width: '61.5%' }}>
              <div className="table-wrap" style={{ margin: 0 }}>
                <table className="data-table" style={{ marginBottom: 0, width: 'auto' }}>
                  <thead>
                    <tr>
                      <th>Secteur</th>
                      <th>Taux</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendeurRates.map((r: any, i: number) => (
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
          )}
        </div>
      </div>

      {payments.length > 0 ? (
        <div className="card" style={{ marginTop: 16 }}>
          <h2 className="panel__title">Historique des déclarations de paiement</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Montant</th>
                  <th>Canal</th>
                  <th>Statut</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.publicId}>
                    <td>{p.publicId}</td>
                    <td>{formatFcfa(p.amount)}</td>
                    <td>{p.method}</td>
                    <td>{p.status}</td>
                    <td>{formatDateTime(p.createdAt)}</td>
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