// Commandes clients — dossiers de commande transmis par les clients au vendeur.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { MessageSquare, Send, ShoppingCart } from 'lucide-react';
import { supportApi } from '../../api/endpoints';
import { formatDateTime } from '../../common/format';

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

export function OrdersPage() {
  const [conversations, setConversations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await supportApi.conversations();
      setConversations(Array.isArray(list) ? list : []);
      setError('');
    } catch {
      setError('Commandes momentanément indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => { void load(); }, [load]);

  const orders = useMemo(
    () => conversations.filter((c) => ((c as OrderItem)?.subject ?? '').startsWith(ORDER_PREFIX)) as OrderItem[],
    [conversations],
  );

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

  const detail = messages.find((m) => m.body.trim().length > 0);

  return (
    <>
      <header className={"page-header" + (new URLSearchParams(window.location.search).has('historique') ? ' orders-historique' : '')}>
        <div>
          <h1>Commandes clients</h1>
          <p className="page-header__subtitle">
            Demandes de commande envoyées depuis votre vitrine. Chaque dossier est suivi par un agent ALL BUSINESS.
          </p>
        </div>
        <div className="page-header__actions">
          <button type="button" className="btn btn--secondary" onClick={() => void load()}>Rafraîchir</button>
        </div>
      </header>

      {error ? <div className="alert alert--error">{error}</div> : null}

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
                        <Link to={`/commandes/${o.publicId ?? ''}`} className="order-action">Ouvrir <ArrowUpRight size={13} /></Link>
                      </div>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </section>

        <section className="card">
          <div className="section-head" style={{ marginTop: 0 }}>
            <h2>Détails de la commande</h2>
          </div>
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
