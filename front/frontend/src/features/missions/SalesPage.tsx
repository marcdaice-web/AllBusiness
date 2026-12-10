// Ventes & commissions — vendeur (ses ventes) et finance/admin (toutes les ventes).
// Le vendeur peut ouvrir le détail d'une vente et enregistrer une vente issue
// d'une mise en relation (produit publié, client, montant, commission).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/client';
import { productsApi, type ProductItem, type ProductSale } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import {
  Alert, Badge, Button, DataTable, Empty, Input, Modal, PageHeader, Select, Spinner,
} from '../../components/ui';
import { ExportActions } from '../../components/ui/ExportActions';
import { formatDate, formatDateTime, formatFcfa } from '../../common/format';
import { CommissionBaremeCard } from '../finance/finance-shared';

// Le backend enregistre une vente au statut « confirmed » (aucune vente « paid »/« pending »).
const SALE_STATUS_LABELS: Record<string, string> = {
  confirmed: 'Confirmée',
  cancelled: 'Annulée',
  pending: 'En attente',
};

const STATUS_OPTIONS = [
  { value: 'all', label: 'Tous les statuts' },
  { value: 'confirmed', label: 'Confirmée' },
  { value: 'cancelled', label: 'Annulée' },
];

type SaleForm = {
  productPublicId: string;
  saleAmountFcfa: string;
  buyerName: string;
  buyerPhone: string;
  buyerEmail: string;
  commissionRatePct: string;
};

const EMPTY_FORM: SaleForm = {
  productPublicId: '',
  saleAmountFcfa: '',
  buyerName: '',
  buyerPhone: '',
  buyerEmail: '',
  commissionRatePct: '',
};

export function SalesPage() {
  const { can, hasAnyRole } = useAuth();
  // Un vendeur ne voit que ses ventes : la colonne « Vendeur » n'apporte rien et
  // élargissait le tableau au point de masquer Statut/Date/Détail.
  const showSeller = can('sale.view_all');
  const [sales, setSales] = useState<ProductSale[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string>('all');

  const [detail, setDetail] = useState<ProductSale | null>(null);
  const [creating, setCreating] = useState(false);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [form, setForm] = useState<SaleForm>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await productsApi.sales();
      setSales(Array.isArray(res) ? res : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Ventes momentanément indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (status !== 'all' && s.status !== status) return false;
      if (!q) return true;
      return [s.productName, s.sellerName, s.buyerName, s.publicId]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [sales, search, status]);

  const totals = useMemo(
    () => filtered.reduce(
      (acc, s) => ({
        amount: acc.amount + s.saleAmountFcfa,
        commission: acc.commission + s.commissionAmountFcfa,
        net: acc.net + s.netSellerFcfa,
      }),
      { amount: 0, commission: 0, net: 0 },
    ),
    [filtered],
  );

  const openCreate = async () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setCreating(true);
    try {
      const mine = await productsApi.mine();
      setProducts((Array.isArray(mine) ? mine : []).filter((p) => p.status === 'published'));
    } catch {
      setProducts([]);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const amount = Number(form.saleAmountFcfa);
    if (!form.productPublicId) { setFormError('Sélectionnez un produit publié.'); return; }
    if (!Number.isSafeInteger(amount) || amount <= 0) { setFormError('Le montant doit être un entier FCFA positif.'); return; }
    if (form.buyerName.trim().length < 2) { setFormError('Le nom du client est obligatoire.'); return; }
    const commission = form.commissionRatePct.trim() === '' ? undefined : Number(form.commissionRatePct);
    if (commission !== undefined && (!Number.isFinite(commission) || commission < 5 || commission > 30)) {
      setFormError('La commission doit être comprise entre 5 % et 30 %.');
      return;
    }
    setSaving(true);
    try {
      await productsApi.recordSale(form.productPublicId, {
        saleAmountFcfa: amount,
        buyerName: form.buyerName.trim(),
        ...(form.buyerPhone.trim() ? { buyerPhone: form.buyerPhone.trim() } : {}),
        ...(form.buyerEmail.trim() ? { buyerEmail: form.buyerEmail.trim() } : {}),
        ...(commission !== undefined ? { commissionRatePct: commission } : {}),
      });
      setCreating(false);
      setNotice('Vente enregistrée : commission calculée et net vendeur mis à jour.');
      void load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Enregistrement de la vente impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Ventes & commissions"
        subtitle={can('sale.view_all')
          ? 'Toutes les ventes enregistrées sur la plateforme, commissions ALL BUSINESS incluses.'
          : 'Vos ventes enregistrées, commissions ALL BUSINESS et montant net à percevoir.'}
      >
        
        {can('sale.record') ? (
          <Button onClick={() => void openCreate()}>+ Enregistrer une vente</Button>
        ) : null}
        <ExportActions resource="sales" label="Exporter les ventes" />
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {notice ? <Alert kind="success">{notice}</Alert> : null}

      <div className="stat-grid">
        <div className="stat">
          <span className="stat__label">Chiffre d’affaires</span>
          <span className="stat__value">{formatFcfa(totals.amount)}</span>
        </div>
        <div className="stat">
          <span className="stat__label">Commissions</span>
          <span className="stat__value">{formatFcfa(totals.commission)}</span>
        </div>
        <div className="stat">
          <span className="stat__label">Net vendeur</span>
          <span className="stat__value">{formatFcfa(totals.net)}</span>
        </div>
        <div className="stat">
          <span className="stat__label">Ventes affichées</span>
          <span className="stat__value">{filtered.length}</span>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="grid-2" style={{ alignItems: 'end' }}>
          <Input label="Rechercher" value={search} onChange={setSearch} placeholder="Produit, vendeur, client, référence…" />
          <Select label="Statut" value={status} onChange={(v) => setStatus(v || 'all')} options={STATUS_OPTIONS} />
        </div>

        {loading ? (
          <Spinner label="Chargement des ventes…" />
        ) : filtered.length === 0 ? (
          <Empty>Aucune vente ne correspond aux filtres.</Empty>
        ) : (
          <DataTable
            columns={[
              { key: 'product', header: 'Produit' },
              ...(showSeller ? [{ key: 'seller', header: 'Vendeur' }] : []),
              { key: 'buyer', header: 'Client' },
              { key: 'amount', header: 'Montant' },
              { key: 'commission', header: 'Commission' },
              { key: 'net', header: 'Net vendeur' },
              { key: 'status', header: 'Statut' },
              { key: 'date', header: 'Date' },
              { key: 'actions', header: 'Détail' },
            ]}
            rows={filtered.map((s) => [
              <div key={`${s.publicId}-p`} style={{ minWidth: 0, maxWidth: 230, whiteSpace: 'normal' }}>
                {s.productName}
              </div>,
              ...(showSeller ? [<span key={`${s.publicId}-s`} style={{ display: 'block', maxWidth: 150, whiteSpace: 'normal' }}>{s.sellerName}</span>] : []),
              s.buyerName,
              <span className="money">{formatFcfa(s.saleAmountFcfa)}</span>,
              <span key={`${s.publicId}-c`}>
                <span className="money" style={{ display: 'block' }}>{formatFcfa(s.commissionAmountFcfa)}</span>
                <span className="card-note" style={{ display: 'block', fontSize: 11.5, margin: 0 }}>{s.commissionRatePct} %</span>
              </span>,
              <span className="money">{formatFcfa(s.netSellerFcfa)}</span>,
              <Badge status={s.status} label={SALE_STATUS_LABELS[s.status] ?? s.status} />,
              formatDate(s.soldAt),
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDetail(s)}>Ouvrir</button>,
            ])}
          />
        )}
      </div>

      {/* ---------- Détail d'une vente ---------- */}
      <Modal open={detail !== null} title="Détail de la vente" onClose={() => setDetail(null)}>
        {detail ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              {detail.productImageUrl ? (
                <img
                  src={detail.productImageUrl}
                  alt=""
                  style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 12, border: '1px solid var(--cl-line)' }}
                />
              ) : null}
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: '0 0 4px' }}>{detail.productName}</h3>
                <p className="card-note">Référence vente : {detail.publicId}</p>
                <p className="card-note">Vendeur : {detail.sellerName}</p>
                <p className="card-note">Client : {detail.buyerName}</p>
              </div>
            </div>

            <dl className="showcase-detail__meta">
              <dt>Montant de la vente</dt>
              <dd className="money">{formatFcfa(detail.saleAmountFcfa)}</dd>
              <dt>Taux de commission</dt>
              <dd>{detail.commissionRatePct} %</dd>
              <dt>Commission ALL BUSINESS</dt>
              <dd className="money">{formatFcfa(detail.commissionAmountFcfa)}</dd>
              <dt>Net vendeur</dt>
              <dd className="money">{formatFcfa(detail.netSellerFcfa)}</dd>
              <dt>Statut</dt>
              <dd><Badge status={detail.status} label={SALE_STATUS_LABELS[detail.status] ?? detail.status} /></dd>
              <dt>Date de la vente</dt>
              <dd>{formatDateTime(detail.soldAt)}</dd>
              <dt>Téléphone client</dt>
              <dd>{detail.buyerPhone || '—'}</dd>
              <dt>E-mail client</dt>
              <dd>{detail.buyerEmail || '—'}</dd>
            </dl>
          </div>
        ) : null}
      </Modal>

      {/* ---------- Enregistrement d'une vente (vendeur) ---------- */}
      <Modal open={creating} title="Enregistrer une vente" onClose={() => setCreating(false)}>
        {formError ? <Alert kind="error">{formError}</Alert> : null}
        <form onSubmit={submit}>
          {products.length === 0 ? (
            <Alert kind="warning">
              Aucun produit publié. Publiez et faites approuver une annonce avant d’enregistrer une vente.
            </Alert>
          ) : (
            <Select
              label="Produit vendu"
              value={form.productPublicId}
              onChange={(v) => setForm({ ...form, productPublicId: v })}
              options={products.map((p) => ({ value: p.publicId, label: `${p.name} — ${formatFcfa(p.promoPriceFcfa ?? p.priceFcfa)}` }))}
              allowEmpty
              emptyLabel="Sélectionner un produit"
            />
          )}
          <Input label="Montant de la vente (FCFA)" type="number" value={form.saleAmountFcfa} onChange={(v) => setForm({ ...form, saleAmountFcfa: v })} required />
          <Input label="Nom du client" value={form.buyerName} onChange={(v) => setForm({ ...form, buyerName: v })} required />
          <Input label="Téléphone du client (optionnel)" value={form.buyerPhone} onChange={(v) => setForm({ ...form, buyerPhone: v })} placeholder="+242 06 000 00 00" />
          <Input label="E-mail du client (optionnel)" type="email" value={form.buyerEmail} onChange={(v) => setForm({ ...form, buyerEmail: v })} />
          <Input label="Taux de commission % (optionnel, 5 à 30)" type="number" value={form.commissionRatePct} onChange={(v) => setForm({ ...form, commissionRatePct: v })} placeholder="5" />
          <p className="card-note">
            La commission est figée sur la vente enregistrée ; le net vendeur est calculé automatiquement.
          </p>
          <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
            <Button type="submit" disabled={saving || products.length === 0}>
              {saving ? 'Enregistrement…' : 'Enregistrer la vente'}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setCreating(false)}>Annuler</Button>
          </div>
        </form>
      </Modal>

      {hasAnyRole('vendeur') ? (
        <CommissionBaremeCard
          category="vendeurs"
          title="Commission — barème des vendeurs"
          subtitle="Taux, tranches et commissions qui vous sont applicables, mis à jour par le responsable financier."
        />
      ) : null}
    </>
  );
}
