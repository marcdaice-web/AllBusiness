// Commandes clients — dossiers de commande transmis par les clients au vendeur.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Send, ShoppingCart } from 'lucide-react';
import { productsApi, supportApi, type ProductOrder } from '../../api/endpoints';
import { formatDateTime } from '../../common/format';
import { ApiError } from '../../api/client';

const ORDER_PREFIX = 'Commande produit';

type OrderItem = {
  publicId?: string | null;
  requestPublicId?: string | null;
  subject?: string | null;
  clientName?: string | null;
  amount?: number | null;
  message?: string | null;
  createdAt?: string | Date | null;
};

const STATUS_LABELS: Record<string, string> = {
  received: 'Reçue',
  pending: 'En attente',
  confirmed: 'Confirmée',
  preparing: 'En préparation',
  shipped: 'Expédiée',
  delivered: 'Livrée',
  completed: 'Terminée',
  cancelled: 'Annulée',
};

const STATUS_CLASSES: Record<string, string> = {
  received: 'badge--info',
  pending: 'badge--warning',
  confirmed: 'badge--info',
  preparing: 'badge--warning',
  shipped: 'badge--info',
  delivered: 'badge--success',
  completed: 'badge--success',
  cancelled: 'badge--danger',
};

const STATUS_OPTIONS = ['received', 'pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'completed', 'cancelled'];

export function OrdersPage() {
  const [conversations, setConversations] = useState<any[]>([]);
  const [productOrders, setProductOrders] = useState<ProductOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await supportApi.conversations();
      setConversations(Array.isArray(list) ? list : []);
      setError('');
    } catch {
      setError('Les commandes sont indisponibles pour le moment. Réessayez plus tard.');
    } finally {
      setLoading(false);
    }
    try {
      const po = await productsApi.orders();
      setProductOrders(Array.isArray(po) ? po : []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const orders = useMemo(
    () => conversations.filter((c) => ((c as OrderItem)?.subject ?? '').startsWith(ORDER_PREFIX)) as OrderItem[],
    [conversations],
  );

  const filteredProductOrders = useMemo(() => {
    return productOrders.filter((o) => {
      if (statusFilter && o.status !== statusFilter) return false;
      if (productSearch.trim()) {
        const q = productSearch.trim().toLowerCase();
        const hay = `${o.publicId} ${o.productName} ${o.buyerName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [productOrders, statusFilter, productSearch]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const o of productOrders) counts[o.status] = (counts[o.status] ?? 0) + 1;
    return counts;
  }, [productOrders]);

  const open = async (order: any) => {
    setSelected(order);
    setMessages([]);
    try {
      const list = await supportApi.messages(order.publicId);
      setMessages(Array.isArray(list) ? list : []);
    } catch {
      setMessages([]);
    }
  };

  const send = async () => {
    if (!selected || !reply.trim()) return;
    setBusy(true);
    try {
      await supportApi.postMessage(selected.publicId, { body: reply.trim() });
      setReply('');
      const list = await supportApi.messages(selected.publicId);
      setMessages(Array.isArray(list) ? list : []);
    } catch {
      setError('Le message n’a pas pu être envoyé.');
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (publicId: string, status: string) => {
    setUpdatingId(publicId);
    setActionError('');
    try {
      await productsApi.updateOrderStatus(publicId, status);
      setProductOrders((prev) => prev.map((o) => o.publicId === publicId ? { ...o, status } : o));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Mise à jour impossible.');
    } finally {
      setUpdatingId(null);
    }
  };

  const detail = messages.find((m) => m.body.trim().length > 0);

  return (
    <>
      <header className={"page-header" + (new URLSearchParams(window.location.search).has('historique') ? ' orders-historique' : '')}>
        <div>
          <h1>Ventes et commandes</h1>
          <p className="page-header__subtitle">
            Demandes de commande envoyées depuis votre vitrine. Chaque dossier est suivi par un agent ALL BUSINESS.
          </p>
        </div>
        <div className="page-header__actions" />
      </header>

      {error ? <div className="alert alert--error">{error}</div> : null}
      {actionError ? <div className="alert alert--error">{actionError}</div> : null}

      {/* Badges de statuts des commandes produits */}
      {productOrders.length > 0 ? (
        <div className="stat-grid" style={{ marginBottom: 16 }}>
          <div className="stat"><span className="stat__value">{productOrders.length}</span><span className="stat__label">Commandes produits</span></div>
          {STATUS_OPTIONS.map((s) => statusCounts[s] ? (
            <div className="stat" key={s} style={{ cursor: 'pointer' }} onClick={() => setStatusFilter(statusFilter === s ? '' : s)}>
              <span className="stat__value">{statusCounts[s]}</span>
              <span className="stat__label">{STATUS_LABELS[s] ?? s}</span>
            </div>
          ) : null)}
        </div>
      ) : null}

      {productOrders.length > 0 ? (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Commandes produits reçues</h2>
            <span className="chip">{filteredProductOrders.length}</span>
          </div>
          <div className="ops-filters" style={{ marginBottom: 12 }}>
            <div className="ops-filters__row">
              <label className="cp-field" style={{ flex: '0 0 180px', minWidth: 140 }}>
                <span>Statut</span>
                <select className="cp-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="">Tous</option>
                  {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>)}
                </select>
              </label>
              <label className="cp-field" style={{ flex: '1 1 200px', minWidth: 160 }}>
                <span>Recherche</span>
                <input className="cp-input" value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder="Référence, produit, client…" />
              </label>
              {statusFilter || productSearch ? (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setStatusFilter(''); setProductSearch(''); }}>Réinitialiser</button>
              ) : null}
            </div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Client</th>
                  <th>Produit</th>
                  <th>Quantité</th>
                  <th>Montant</th>
                  <th>Commission</th>
                  <th>Net</th>
                  <th>Statut</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredProductOrders.map((o) => (
                  <tr key={o.publicId}>
                    <td>{o.publicId}</td>
                    <td>{o.buyerName ?? '—'}</td>
                    <td>{o.productName}</td>
                    <td>{o.quantity}</td>
                    <td>{o.totalAmountFcfa.toLocaleString('fr-FR')} FCFA</td>
                    <td>{o.commissionAmountFcfa.toLocaleString('fr-FR')} FCFA ({o.commissionRatePct} %)</td>
                    <td>{o.netSellerFcfa.toLocaleString('fr-FR')} FCFA</td>
                    <td>
                      <span className={`badge ${STATUS_CLASSES[o.status] ?? ''}`}>{STATUS_LABELS[o.status] ?? o.status}</span>
                    </td>
                    <td>
                      <select
                        className="cp-select"
                        value={o.status}
                        disabled={updatingId === o.publicId}
                        onChange={(e) => void changeStatus(o.publicId, e.target.value)}
                        style={{ minWidth: 130 }}
                      >
                        {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
                {filteredProductOrders.length === 0 ? (
                  <tr><td colSpan={9} style={{ textAlign: 'center', padding: 16 }}>Aucune commande pour ce filtre.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Commandes reçues</h2>
            <span className="chip">{orders.length}</span>
          </div>
          {loading ? <div className="spinner"><span aria-hidden="true" /> Chargement…</div> : null}
          {error ? <div className="alert alert--error">{error}</div> : null}
          {loading ? <div className="orders-active__loading">Chargement des commandes…</div> : null}
          {!loading && orders.length === 0 ? (
            <div className="orders-active__empty"><ShoppingCart size={24} style={{ marginRight: 8, verticalAlign: 'middle', marginBottom: 6 }} />Aucune commande reçue pour le moment.</div>
          ) : null}
          {!loading && orders.length > 0 ? (
            <div className="orders-list">
              {orders.map((o) => (
                <article key={o.publicId} className="orders-item">
                  <div className="orders-item__media">
                    <span className="order-card__ref">{o.requestPublicId ?? o.publicId}</span>
                    <span className="order-card__desc">{o.subject?.replace(`${ORDER_PREFIX} — `, '') ?? o.subject}</span>
                  </div>
                  <div className="orders-item__body">
                    <div className="orders-item__meta">
                      <div><span className="order-card__label">Client</span><span className="order-card__value">{o.clientName ?? '—'}</span></div>
                      <div><span className="order-card__label">Montant</span><span className="order-card__value">{o.amount ? `${o.amount.toLocaleString('fr-FR')} FCFA` : '—'}</span></div>
                      <div><span className="order-card__label">Date</span><span className="order-card__value">{typeof o.createdAt === 'string' ? formatDateTime(o.createdAt) : '—'}</span></div>
                    </div>
                    {o.message && (
                      <div className="order-card__message">
                        <span className="order-card__label">Message du client</span>
                        <p>{o.message}</p>
                      </div>
                    )}
                                          <div className="orders-item__actions">
                        <button type="button" className="order-action" onClick={() => void open(o)}>Ouvrir <ArrowUpRight size={13} /></button>
                      </div>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </section>

        <section className="card">
          <div className="section-head"><h2>Détails de la commande</h2></div>
          {!selected ? (
                          <div className="empty-state orders-historique__empty-message">Sélectionnez une commande pour consulter les informations et répondre au client.</div>
          ) : (
            <>
              <div style={{ fontSize: 13.4, fontWeight: 700 }}>{selected.subject}</div>
              <div style={{ fontSize: 11.6, color: 'var(--cl-muted)', marginTop: 2 }}>
                Référence dossier : {selected.requestPublicId ?? '—'}
              </div>
              <div style={{ marginTop: 12, padding: '11px 12px', borderRadius: 12, background: 'var(--cl-surface-2)', border: '1px solid var(--cl-line)', whiteSpace: 'pre-wrap', fontSize: 12.8, color: 'var(--cl-ink-soft)' }}>
                {detail?.body ?? 'Aucun détail disponible.'}
              </div>
              <div className="section-head"><h2>Échanges</h2></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, maxHeight: 300, overflowY: 'auto' }}>
                {messages.map((m) => (
                  <div key={m.id} style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--cl-surface-2)', border: '1px solid var(--cl-line)' }}>
                    <div style={{ fontSize: 10.8, color: 'var(--cl-muted)' }}>{formatDateTime(m.createdAt)}</div>
                    <div style={{ fontSize: 12.6, whiteSpace: 'pre-wrap' }}>{m.body}</div>
                  </div>
                ))}
                {messages.length === 0 ? <div className="empty-state">Aucun message.</div> : null}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <input
                  className="input"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Répondre au client…"
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
                />
                <button type="button" className="btn btn--primary" disabled={busy || !reply.trim()} onClick={() => void send()}>
                  <Send size={15} /> Envoyer
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}