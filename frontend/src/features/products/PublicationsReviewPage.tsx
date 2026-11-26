// Publications  valider (7) -- l'administrateur principal examinée les demandes des
// vendeurs, les approuve ou les rejette avec motif, conforme  la charte  Espace
// client all business .
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { productsApi, type ProductItem } from '../../api/endpoints';
import { formatFcfa, formatDateTime } from '../../common/format';
import { Alert, Badge, Button, Empty, PageHeader, Spinner } from '../../components/ui';
import '../products/products.css';




const STATUS_LABELS: Record<string, { label: string; badge: string }> = {
  pending_review: { label: 'En attente de validation', badge: 'warning' },
  published: { label: 'Approuve -- visible', badge: 'success' },
  rejected: { label: 'Rejetée', badge: 'danger' },
};

export function PublicationsReviewPage() {
  const [tab, setTab] = useState<'pending_review' | 'published' | 'rejected'>('pending_review');
  const [rows, setRows] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');

  const load = useCallback(async (status: typeof tab) => {
    setLoading(true);
    try {
      const res = await productsApi.listForReview(status);
      setRows(Array.from(res));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Publications indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(tab); }, [load, tab]);

  const review = async (publicId: string, action: 'approve' | 'reject', reason?: string) => {
    setBusyId(publicId);
    setError('');
    setInfo('');
    try {
      await productsApi.review(publicId, { action, reason });
      setInfo(action === 'approve'
        ? 'Publication approuve : elle est maintenant visible par les clients.'
        : 'Publication rejetée avec motif -- le vendeur peut la modifier et la redposer.');
      setRejectOpen(null);
      setRejectReason('');
      await load(tab);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Décision impossible -- réessayez.';
      if (action === 'reject') setRejectError(message);
      else setError(message);
    } finally {
      setBusyId(null);
    }
  };

  const openReject = (publicId: string) => {
    setRejectOpen(publicId);
    setRejectReason('');
    setRejectError('');
  };

  return (
    <>
      <PageHeader  title="Publications à valider"
  subtitle="Les articles déposés par les vendeurs : approuvez pour les rendre visibles dans le catalogue, ou rejetez en indiquant un motif."
/>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      <div className="product-tabs" role="tablist" aria-label="Statut des publications">
        { ([
          ['pending_review', 'En attente'],
          ['published', 'Approuvées'],
          ['rejected', 'Rejetées'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={`product-tab ${tab === value ? 'is-active' : ''}`}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <Spinner label="Chargement des publications..." />
      ) : rows.length === 0 ? (
        <Empty>
          {tab === 'pending_review'
            ? 'Aucune publication en attente, tout est traité.'
            : 'Aucune publication dans cette catégorie.'}
        </Empty>
      ) : (
        <div className="product-grid">
          {rows.map((p) => {
            const st = STATUS_LABELS[p.status] ?? { label: p.status, badge: 'neutral' };
            return (
              <article key={p.publicId} className="product-card">
                <div className="product-card__head">
                  <span className="product-card__price">{formatFcfa(p.priceFcfa)}</span>
                  <Badge status={st.badge} label={st.label} />
                </div><h3 className="product-card__name">{p.name}</h3>
                <p className="product-card__desc">{p.description}</p>
                <span className="product-card__seller">
                  {p.seller?.name ?? 'Vendeur'} -- déposé le {formatDateTime(p.createdAt ?? null)}
                </span>
                {tab === 'pending_review' && rejectOpen === p.publicId ? (
                  <div className="product-review__reject">
                    <label className="field">
                      <span>Motif du rejet *</span>
                      <textarea
                        rows={2} value={rejectReason} required maxLength={500}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Ex. : description insuffisante, produit non conforme aux règles..."
                      />
                    </label>
                    {rejectError ? <Alert kind="error">{rejectError}</Alert> : null}
                    <div className="product-review__buttons">
                      <Button type="button" variant="danger" disabled={busyId === p.publicId || rejectReason.trim().length < 3}
                        onClick={() => void review(p.publicId, 'reject', rejectReason.trim())}>
                        Confirmer le rejet
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => { setRejectOpen(null); setRejectError(''); }}>
                        Annuler
                      </Button>
                    </div>
                  </div>
                ) : null}

                {tab === 'pending_review' && rejectOpen !== p.publicId ? (
                  <div className="product-card__actions">
                    <Button type="button" disabled={busyId === p.publicId} onClick={() => void review(p.publicId, 'approve')}>
                      Approuver
                    </Button>
                    <Button type="button" variant="danger" disabled={busyId === p.publicId} onClick={() => openReject(p.publicId)}>
                      Rejeter
                    </Button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
