import { useCallback, useEffect, useMemo, useState } from 'react';
import { Star, Trash2, Pencil } from 'lucide-react';
import { productsApi, type ProductReview } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { formatDateTime } from '../../common/format';
import { CAlert, CEmpty, CModal, CPageHead, CSpinner, errorMessage } from './client-ui';

export function ClientReviewsPage() {
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState<ProductReview | null>(null);
  const [editRating, setEditRating] = useState(5);
  const [editComment, setEditComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductReview | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await productsApi.reviewsMine();
      setReviews(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(errorMessage(err, 'Avis indisponibles.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openEdit = (r: ProductReview) => {
    setEditing(r);
    setEditRating(r.rating);
    setEditComment(r.comment ?? '');
    setError('');
    setMsg('');
  };

  const submitEdit = async () => {
    if (!editing) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await productsApi.updateReview(editing.publicId, { rating: editRating, comment: editComment.trim() || undefined });
      setReviews((prev) => prev.map((r) => r.publicId === editing.publicId ? { ...r, rating: editRating, comment: editComment.trim() } : r));
      setEditing(null);
      setMsg('Avis mis à jour.');
    } catch (err) {
      setError(errorMessage(err, 'Modification impossible.'));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await productsApi.deleteReview(deleteTarget.publicId);
      setReviews((prev) => prev.filter((r) => r.publicId !== deleteTarget.publicId));
      setDeleteTarget(null);
      setMsg('Avis supprimé.');
    } catch (err) {
      setError(errorMessage(err, 'Suppression impossible.'));
    } finally {
      setBusy(false);
    }
  };

  const average = useMemo(() => reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0, [reviews]);

  return (
    <>
      <CPageHead eyebrow="Mes avis" title="Mes avis produits" subtitle="Les évaluations que vous avez publiées sur les produits achetés." />
      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {msg ? <CAlert kind="success">{msg}</CAlert> : null}

      <div className="stat-grid" style={{ marginBottom: 16 }}>
        <div className="stat"><span className="stat__value">{reviews.length}</span><span className="stat__label">Avis publiés</span></div>
        <div className="stat"><span className="stat__value">{average.toFixed(1)}</span><span className="stat__label">Note moyenne</span></div>
      </div>

      {loading ? <CSpinner label="Chargement des avis…" /> : reviews.length === 0 ? (
        <CEmpty icon={Star}>Vous n'avez encore publié aucun avis.</CEmpty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Produit</th>
                <th>Vendeur</th>
                <th>Note</th>
                <th>Commentaire</th>
                <th>Date</th>
                <th>Réponse vendeur</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {reviews.map((r) => (
                <tr key={r.publicId}>
                  <td>{r.productName ?? '—'}</td>
                  <td>{r.sellerName ?? '—'}</td>
                  <td>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} size={12} fill={i < r.rating ? 'currentColor' : 'none'} />
                    ))}
                  </td>
                  <td>{r.comment || '—'}</td>
                  <td>{formatDateTime(r.createdAt)}</td>
                  <td>{r.vendorReply ? r.vendorReply : '—'}</td>
                  <td style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => openEdit(r)}>
                      <Pencil size={13} /> Modifier
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDeleteTarget(r)}>
                      <Trash2 size={13} /> Supprimer
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing ? (
        <CModal open={true} title="Modifier l'avis" onClose={() => setEditing(null)}>
          <div style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className="cp-btn cp-btn--ghost cp-btn--sm"
                onClick={() => setEditRating(n)}
                style={{ color: n <= editRating ? '#f5a623' : 'inherit' }}
              >
                ★
              </button>
            ))}
          </div>
          <textarea
            className="cp-textarea"
            rows={3}
            value={editComment}
            onChange={(e) => setEditComment(e.target.value)}
            placeholder="Votre commentaire (optionnel)"
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setEditing(null)} disabled={busy}>Annuler</button>
            <button type="button" className="cp-btn cp-btn--primary" onClick={() => void submitEdit()} disabled={busy}>
              {busy ? 'Envoi…' : 'Enregistrer'}
            </button>
          </div>
        </CModal>
      ) : null}

      {deleteTarget ? (
        <CModal open={true} title="Supprimer cet avis" onClose={() => setDeleteTarget(null)}>
          <p>Supprimer votre avis sur « {deleteTarget.productName} » ? Cette action est définitive.</p>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setDeleteTarget(null)} disabled={busy}>Annuler</button>
            <button type="button" className="cp-btn cp-btn--primary" onClick={() => void confirmDelete()} disabled={busy}>
              {busy ? 'Suppression…' : 'Supprimer'}
            </button>
          </div>
        </CModal>
      ) : null}
    </>
  );
}