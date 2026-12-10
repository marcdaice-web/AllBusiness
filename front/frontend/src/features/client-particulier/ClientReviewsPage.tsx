import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, PackageCheck, Pencil, Star, Trash2 } from 'lucide-react';
import { resolveApiUrl } from '../../api/client';
import { productsApi, type ProductOrder, type ProductReview } from '../../api/endpoints';
import { formatDate, formatDateTime, formatFcfa } from '../../common/format';
import {
  CAlert,
  CEmpty,
  CModal,
  CPageHead,
  CPanel,
  CSpinner,
  StatusBadge,
  errorMessage,
  labelFor,
  initialsOf,
} from './client-ui';

function Stars({ value, onChange, size = 18 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  return (
    <span className="cp-row" style={{ gap: 3 }} role={onChange ? 'radiogroup' : undefined} aria-label="Note sur 5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!onChange}
          onClick={() => onChange?.(n)}
          aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
          aria-checked={value === n}
          role={onChange ? 'radio' : undefined}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            cursor: onChange ? 'pointer' : 'default',
            color: n <= value ? '#f5a623' : 'var(--cp-muted)',
            display: 'inline-flex',
          }}
        >
          <Star size={size} fill={n <= value ? 'currentColor' : 'none'} />
        </button>
      ))}
    </span>
  );
}

export function ClientReviewsPage() {
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [orders, setOrders] = useState<ProductOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [createFor, setCreateFor] = useState<ProductOrder | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const [editing, setEditing] = useState<ProductReview | null>(null);
  const [editRating, setEditRating] = useState(5);
  const [editComment, setEditComment] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ProductReview | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [mine, orderList] = await Promise.all([
        productsApi.reviewsMine(),
        productsApi.ordersMine().catch(() => []),
      ]);
      setReviews(Array.isArray(mine) ? mine : []);
      setOrders(Array.isArray(orderList) ? orderList : []);
    } catch (err) {
      setError(errorMessage(err, 'Avis et commandes indisponibles.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const reviewsByOrder = useMemo(() => {
    const map = new Map<string, ProductReview>();
    for (const review of reviews) {
      if (review.orderPublicId) map.set(review.orderPublicId, review);
    }
    return map;
  }, [reviews]);

  // Seuls les produits réellement reçus (commande terminée) sont proposés à
  // l'évaluation. Les commandes déjà évaluées restent affichées avec l'avis.
  const reviewable = useMemo(
    () => orders.filter((o) => o.status === 'completed' || reviewsByOrder.has(o.publicId)),
    [orders, reviewsByOrder],
  );

  const openCreate = (order: ProductOrder) => {
    setCreateFor(order);
    setRating(5);
    setComment('');
    setError('');
    setMsg('');
  };

  const submitCreate = async () => {
    if (!createFor?.productPublicId) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await productsApi.createReview(createFor.productPublicId, {
        rating,
        comment: comment.trim() || undefined,
      });
      setCreateFor(null);
      setMsg('Merci ! Votre avis vérifié a été publié.');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Publication de l’avis impossible.'));
    } finally {
      setBusy(false);
    }
  };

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
      setEditing(null);
      setMsg('Avis mis à jour.');
      await load();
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
      setDeleteTarget(null);
      setMsg('Avis supprimé.');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Suppression impossible.'));
    } finally {
      setBusy(false);
    }
  };

  const average = useMemo(
    () => (reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0),
    [reviews],
  );

  return (
    <>
      <CPageHead
        title="Mes avis"
        subtitle="Évaluez les produits réellement reçus et consultez vos avis publiés."
      />
      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {msg ? <CAlert kind="success">{msg}</CAlert> : null}

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <div className="cp-stat"><span className="cp-stat__value">{reviews.length}</span><span className="cp-stat__label">Avis publiés</span></div>
        <div className="cp-stat"><span className="cp-stat__value">{average.toFixed(1)}</span><span className="cp-stat__label">Note moyenne donnée</span></div>
        <div className="cp-stat"><span className="cp-stat__value">{reviewable.filter((o) => !reviewsByOrder.has(o.publicId)).length}</span><span className="cp-stat__label">Produits à évaluer</span></div>
      </div>

      {loading ? <CSpinner label="Chargement de vos achats et avis…" /> : (
        <>
          <CPanel title="Produits reçus à évaluer" subtitle="Un avis est possible uniquement après confirmation de la réception du produit.">
            {reviewable.length === 0 ? (
              <CEmpty icon={PackageCheck}>Aucun produit reçu en attente d’évaluation.</CEmpty>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                {reviewable.map((order) => {
                  const existing = reviewsByOrder.get(order.publicId);
                  const image = resolveApiUrl(order.productImageUrl);
                  return (
                    <article key={order.publicId} className="cp-card" style={{ padding: 12 }}>
                      <div className="cp-row" style={{ alignItems: 'flex-start', gap: 10 }}>
                        <div style={{ width: 62, height: 62, borderRadius: 9, overflow: 'hidden', background: 'var(--cp-surface-2)', flex: 'none', display: 'grid', placeItems: 'center' }}>
                          {image ? <img src={image} alt={order.productName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <PackageCheck size={22} />}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <strong style={{ fontSize: 13.6 }}>{order.productName}</strong>
                          <div className="cp-hint">Commande {order.publicId} · {order.quantity} article(s) · {formatFcfa(order.totalAmountFcfa)}</div>
                          <div className="cp-hint">Reçu le {formatDate(order.updatedAt ?? order.createdAt)}</div>
                          <div style={{ marginTop: 5 }}><StatusBadge status={order.status} label={labelFor('other', order.status)} /></div>
                        </div>
                      </div>

                      <div className="cp-row" style={{ marginTop: 10, alignItems: 'center', gap: 8 }}>
                        <span style={{ width: 30, height: 30, borderRadius: '50%', overflow: 'hidden', background: 'var(--cp-surface-3)', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700, flex: 'none' }}>
                          {order.sellerAvatarUrl
                            ? <img src={resolveApiUrl(order.sellerAvatarUrl) ?? ''} alt={order.sellerName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : initialsOf({ firstName: order.sellerName, lastName: null })}
                        </span>
                        <span className="cp-hint">Vendeur : <strong style={{ color: 'var(--cp-ink)' }}>{order.sellerName}</strong></span>
                      </div>

                      {existing ? (
                        <div style={{ borderTop: '1px solid var(--cp-line)', marginTop: 10, paddingTop: 9 }}>
                          <div className="cp-row" style={{ justifyContent: 'space-between' }}>
                            <Stars value={existing.rating} />
                            <span className="cp-badge cp-badge--success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><BadgeCheck size={12} /> Avis vérifié</span>
                          </div>
                          <p style={{ fontSize: 12.6, marginTop: 6 }}>{existing.comment || 'Sans commentaire'}</p>
                          {existing.vendorReply ? (
                            <div className="cp-hint" style={{ marginTop: 6, padding: 8, background: 'var(--cp-surface-2)', borderRadius: 8 }}>
                              <strong>Réponse du vendeur :</strong> {existing.vendorReply}
                            </div>
                          ) : null}
                          <div className="cp-row" style={{ marginTop: 8 }}>
                            <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => openEdit(existing)}><Pencil size={13} /> Modifier</button>
                            <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setDeleteTarget(existing)}><Trash2 size={13} /> Supprimer</button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ borderTop: '1px solid var(--cp-line)', marginTop: 10, paddingTop: 9 }}>
                          <p className="cp-hint" style={{ marginBottom: 8 }}>Ce produit a été reçu : vous pouvez publier votre avis.</p>
                          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => openCreate(order)}>
                            <Star size={14} /> Évaluer ce produit
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </CPanel>

          <CPanel title="Mes avis publiés" subtitle="Vous pouvez consulter la réponse du vendeur et modifier votre avis.">
            {reviews.length === 0 ? (
              <CEmpty icon={Star}>Vous n'avez encore publié aucun avis.</CEmpty>
            ) : (
              <div className="cp-table-wrap" style={{ boxShadow: 'none' }}>
                <table className="cp-table" style={{ minWidth: 760 }}>
                  <thead>
                    <tr>
                      <th>Produit</th>
                      <th>Vendeur</th>
                      <th>Note</th>
                      <th>Commentaire</th>
                      <th>Réponse vendeur</th>
                      <th>Publié le</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reviews.map((r) => (
                      <tr key={r.publicId}>
                        <td className="is-strong">{r.productName ?? '—'}</td>
                        <td className="is-muted">{r.sellerName ?? '—'}</td>
                        <td><Stars value={r.rating} size={14} /></td>
                        <td>{r.comment || '—'}</td>
                        <td className="is-muted">{r.vendorReply || '—'}</td>
                        <td className="is-muted">{formatDateTime(r.createdAt)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => openEdit(r)}><Pencil size={13} /></button>
                          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setDeleteTarget(r)}><Trash2 size={13} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CPanel>
        </>
      )}

      {createFor ? (
        <CModal open title={`Évaluer « ${createFor.productName} »`} onClose={() => setCreateFor(null)}>
          <p className="cp-hint" style={{ marginBottom: 8 }}>Commande {createFor.publicId} · reçue le {formatDate(createFor.updatedAt ?? createFor.createdAt)}</p>
          <div style={{ margin: '10px 0' }}>
            <span className="cp-hint" style={{ display: 'block', marginBottom: 6 }}>Votre note *</span>
            <Stars value={rating} onChange={setRating} size={28} />
          </div>
          <label className="cp-field">
            <span>Votre commentaire</span>
            <textarea className="cp-textarea" rows={4} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Qualité, conformité, délai de livraison…" maxLength={1000} />
          </label>
          <p className="cp-hint">Votre avis sera identifié comme vérifié (achat réel et réception confirmée).</p>
          <div className="cp-row" style={{ marginTop: 12 }}>
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setCreateFor(null)} disabled={busy}>Annuler</button>
            <button type="button" className="cp-btn cp-btn--primary" onClick={() => void submitCreate()} disabled={busy}>
              {busy ? 'Publication…' : 'Publier mon avis'}
            </button>
          </div>
        </CModal>
      ) : null}

      {editing ? (
        <CModal open title="Modifier l'avis" onClose={() => setEditing(null)}>
          <div style={{ margin: '8px 0' }}>
            <span className="cp-hint" style={{ display: 'block', marginBottom: 6 }}>Votre note *</span>
            <Stars value={editRating} onChange={setEditRating} size={26} />
          </div>
          <textarea className="cp-textarea" rows={3} value={editComment} onChange={(e) => setEditComment(e.target.value)} placeholder="Votre commentaire (optionnel)" />
          <div className="cp-row" style={{ marginTop: 12 }}>
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setEditing(null)} disabled={busy}>Annuler</button>
            <button type="button" className="cp-btn cp-btn--primary" onClick={() => void submitEdit()} disabled={busy}>
              {busy ? 'Envoi…' : 'Enregistrer'}
            </button>
          </div>
        </CModal>
      ) : null}

      {deleteTarget ? (
        <CModal open title="Supprimer cet avis" onClose={() => setDeleteTarget(null)}>
          <p>Supprimer votre avis sur « {deleteTarget.productName} » ? Cette action est définitive.</p>
          <div className="cp-row" style={{ marginTop: 12 }}>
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
