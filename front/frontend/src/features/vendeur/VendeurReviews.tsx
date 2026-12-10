// Avis clients — consultation et réponse aux avis sur les produits du vendeur.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import { ApiError } from '../../api/client';
import { productsApi, type ProductReview } from '../../api/endpoints';
import { formatDateTime } from '../../common/format';
import { Alert, Empty, PageHeader, Spinner } from '../../components/ui';

export function VendeurReviews() {
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [commentFilter, setCommentFilter] = useState('');
  const [replyTarget, setReplyTarget] = useState<ProductReview | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await productsApi.reviews();
      setReviews(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Avis indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    return reviews.filter((r) => {
      if (ratingFilter && String(r.rating) !== ratingFilter) return false;
      if (productFilter && !r.productName?.toLowerCase().includes(productFilter.toLowerCase())) return false;
      if (commentFilter === 'with' && !r.comment) return false;
      if (commentFilter === 'without' && r.comment) return false;
      return true;
    });
  }, [reviews, ratingFilter, productFilter, commentFilter]);

  const total = reviews.length;
  const positive = reviews.filter((r) => r.rating >= 4).length;
  const neutral = reviews.filter((r) => r.rating === 3).length;
  const negative = reviews.filter((r) => r.rating <= 2).length;
  const average = total ? reviews.reduce((s, r) => s + r.rating, 0) / total : 0;

  const submitReply = async () => {
    if (!replyTarget || !replyText.trim()) return;
    setReplyBusy(true);
    try {
      await productsApi.replyReview(replyTarget.publicId, replyText.trim());
      setReviews((prev) => prev.map((r) => r.publicId === replyTarget.publicId ? { ...r, vendorReply: replyText.trim(), repliedAt: new Date().toISOString() } : r));
      setReplyTarget(null);
      setReplyText('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Réponse impossible.');
    } finally {
      setReplyBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Avis clients" subtitle="Évaluations de vos produits par les clients ayant acheté." />
      {error ? <Alert kind="error">{error}</Alert> : null}

      <div className="stat-grid">
        <div className="stat"><span className="stat__value">{total}</span><span className="stat__label">Total des avis</span></div>
        <div className="stat"><span className="stat__value">{average.toFixed(1)}</span><span className="stat__label">Note moyenne</span></div>
        <div className="stat"><span className="stat__value">{positive}</span><span className="stat__label">Avis positifs</span></div>
        <div className="stat"><span className="stat__value">{neutral}</span><span className="stat__label">Avis neutres</span></div>
        <div className="stat"><span className="stat__value">{negative}</span><span className="stat__label">Avis négatifs</span></div>
      </div>

      <div className="ops-filters">
        <div className="ops-filters__row">
          <label className="cp-field" style={{ flex: '0 0 140px', minWidth: 120 }}>
            <span>Note</span>
            <select className="cp-select" value={ratingFilter} onChange={(e) => setRatingFilter(e.target.value)}>
              <option value="">Toutes</option>
              <option value="5">5 étoiles</option>
              <option value="4">4 étoiles</option>
              <option value="3">3 étoiles</option>
              <option value="2">2 étoiles</option>
              <option value="1">1 étoile</option>
            </select>
          </label>
          <label className="cp-field" style={{ flex: '1 1 200px', minWidth: 160 }}>
            <span>Produit</span>
            <input className="cp-input" value={productFilter} onChange={(e) => setProductFilter(e.target.value)} placeholder="Filtrer par produit…" />
          </label>
          <label className="cp-field" style={{ flex: '0 0 160px', minWidth: 140 }}>
            <span>Commentaire</span>
            <select className="cp-select" value={commentFilter} onChange={(e) => setCommentFilter(e.target.value)}>
              <option value="">Tous</option>
              <option value="with">Avec commentaire</option>
              <option value="without">Sans commentaire</option>
            </select>
          </label>
        </div>
      </div>

      {loading ? <Spinner label="Chargement des avis…" /> : filtered.length === 0 ? (
        <Empty>Aucun avis pour le moment.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Produit</th>
                <th>Client</th>
                <th>Note</th>
                <th>Commentaire</th>
                <th>Date</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.publicId}>
                  <td>{r.productName ?? '—'}</td>
                  <td>{r.buyerName}</td>
                  <td>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} size={12} fill={i < r.rating ? 'currentColor' : 'none'} />
                    ))}
                  </td>
                  <td>{r.comment || '—'}</td>
                  <td>{formatDateTime(r.createdAt)}</td>
                  <td>{r.vendorReply ? 'Répondu' : 'En attente'}</td>
                  <td>
                    {!r.vendorReply ? (
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setReplyTarget(r); setReplyText(''); }}>
                        Répondre
                      </button>
                    ) : (
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setReplyTarget(r); setReplyText(r.vendorReply ?? ''); }}>
                        Modifier
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {replyTarget ? (
        <div className="modal-backdrop" onClick={() => setReplyTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Répondre à l'avis</h3>
            <p><strong>{replyTarget.buyerName}</strong> — {replyTarget.productName}</p>
            <textarea
              className="input"
              rows={4}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Votre réponse…"
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button type="button" className="btn btn--secondary" onClick={() => setReplyTarget(null)} disabled={replyBusy}>Annuler</button>
              <button type="button" className="btn btn--primary" onClick={() => void submitReply()} disabled={replyBusy || !replyText.trim()}>
                {replyBusy ? 'Envoi…' : 'Envoyer'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}