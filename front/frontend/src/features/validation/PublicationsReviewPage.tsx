// Publications à valider — l'administrateur principal examine les demandes des
// vendeurs, les approuve ou les rejette avec motif, conforme à la charte
// Espace client all business (§13.3 / 7.1).
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { productsApi, type ProductItem } from '../../api/endpoints';
import { formatFcfa, formatDateTime } from '../../common/format';
import { Alert, Badge, Button, Empty, PageHeader, Spinner } from '../../components/ui';
import '../products/products.css';

const STATUS_META: Record<string, { label: string; tag: string }> = {
  pending_review: { label: 'En attente de validation', tag: 'Attente' },
  published: { label: 'Approuvée — visible', tag: 'Approuvée' },
  rejected: { label: 'Rejetée', tag: 'Rejetée' },
  draft: { label: 'Brouillon', tag: 'Brouillon' },
  archived: { label: 'Archive', tag: 'Archive' },
};

// Données de démonstration réalistes pour tester la validation des publications.
const DEMO_PRODUCTS: ProductItem[] = [
  {
    publicId: 'PROD-DEMO-0001',
    name: 'Ciment CPJ 425 - sac de 50 kg',
    description: 'Ciment Portland double gazoterre, résistance 425 N/mm2. Conditionnement 50 kg. Livraison en BFC et retour possible.',
    priceFcfa: 7500,
    categoryName: 'Matériaux de construction',
    seller: { publicId: 'DVEND-1', name: 'Albert Longo, BTP Brazzaville' },
    status: 'pending_review',
    createdAt: '2026-10-24T08:30:00.000Z',
  },
  {
    publicId: 'PROD-DEMO-0002',
    name: 'Électricité TDJ - 16 Ampères',
    description: 'Éleveur GF + prises et rallonges. Installation incluse. Certificat de sécurité fourni.',
    priceFcfa: 28000,
    categoryName: 'Électricité',
    seller: { publicId: 'DVEND-2', name: 'Systèmes Lumina' },
    status: 'published',
    createdAt: '2026-10-22T11:15:00.000Z',
  },
  {
    publicId: 'PROD-DEMO-0003',
    name: 'Blanchisserie ménagère - 10 kg',
    description: 'Blanchisserie à domicile, location du poster, gamme blanche et couleur, livraison et retrait dans la journée.',
    priceFcfa: 1800,
    categoryName: 'Services ménagers',
    seller: { publicId: 'DVEND-3', name: 'KiLea Blanc' },
    status: 'published',
    createdAt: '2026-10-20T14:00:00.000Z',
  },
  {
    publicId: 'PROD-DEMO-0004',
    name: 'Location de tondeuse - 24h',
    description: 'Tondeuse à gazon électrique, 20 cm de coupe, livraison sur place, 10000 FCFA par jour, 30000 FCFA pour 30 jours.',
    priceFcfa: 30000,
    categoryName: 'Jardinage',
    seller: { publicId: 'DVEND-4', name: 'Jardin & Vie' },
    status: 'rejected',
    createdAt: '2026-10-19T09:45:00.000Z',
  },
];

export function PublicationsReviewPage() {
  const [tab, setTab] = useState<"pending_review" | "published" | "rejected">("pending_review");
  const [rows, setRows] = useState<ProductItem[]>(DEMO_PRODUCTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");

  const load = useCallback(async (status: typeof tab) => {
    setLoading(true);
    try {
      const res = await productsApi.listForReview(status);
      setRows(Array.from(res));
      setError("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Publications indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(tab);
  }, [load, tab]);

  const review = async (publicId: string, action: "approve" | "reject", reason?: string) => {
    setBusyId(publicId);
    setError("");
    setInfo("");
    try {
      await productsApi.review(publicId, { action, reason });
      setInfo(action === "approve"
        ? 'Publication approuvée : elle est maintenant visible par les clients.'
        : 'Publication rejetée avec motif — le vendeur peut la modifier et la redposer.');
      setRejectOpen(null);
      setRejectReason("");
      setRejectError("");
      void load(tab);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Décision impossible — réessayez.";
      if (action === "reject") setRejectError(message);
      else setError(message);
    } finally {
      setBusyId(null);
    }
  };

  const openReject = (publicId: string) => {
    setRejectOpen(publicId);
    setRejectReason("");
    setRejectError("");
  };

  const closeReject = () => {
    setRejectOpen(null);
    setRejectReason("");
    setRejectError("");
  };

  return (
    <>
      <PageHeader
        title="Publications à valider"
        subtitle="Les articles déposés par les vendeurs : approuvez pour les rendre visibles dans le catalogue, ou rejetez en indiquant un motif."
      />

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      <div className="product-tabs" role="tablist" aria-label="Statut des publications">
        {([
          ["pending_review", "En attente"],
          ["published", "Approuvées"],
          ["rejected", "Rejetées"]
        ] as const)
          .map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={"product-tab " + (tab === value ? "is-active" : "")}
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
            ? 'Aucune publication en attente de validation — tout est traité.'
            : 'Aucune publication dans cette catégorie.'}
        </Empty>
      ) : (
        <div className="product-grid">
          {rows.map((p) => {
            const meta = STATUS_META[p.status] ?? { label: p.status, tag: p.status };
            const needReject = tab === "pending_review" && rejectOpen === p.publicId;
            const showActions = tab === "pending_review" && rejectOpen !== p.publicId;
            return (
              <article key={p.publicId} className="product-card">
                <div className="product-card__head">
                  <span className="product-card__price">{formatFcfa(p.priceFcfa)}</span>
                  <Badge status={p.status} label={meta.tag} />
                </div>
                <h3 className="product-card__name">{p.name}</h3>
                <p className="product-card__desc">{p.description}</p>
                <span className="product-card__seller">
                  {p.seller?.name ?? 'Vendeur'} — déposé le {formatDateTime(p.createdAt ?? null)}
                </span>

                {needReject ? (
                  <div className="product-review__reject">
                    <label className="field">
                      <span>Motif du rejet *</span>
                      <textarea
                        rows={2}
                        value={rejectReason}
                        required
                        maxLength={500}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Ex. : description insuffisante, produit non conforme aux règles..."
                      />
                    </label>
                    {rejectError ? <Alert kind="error">{rejectError}</Alert> : null}
                    <div className="product-review__buttons">
                      <Button
                        type="button"
                        variant="danger"
                        disabled={busyId === p.publicId || rejectReason.trim().length < 3}
                        onClick={() => void review(p.publicId, "reject", rejectReason.trim())}
                      >
                        Confirmer le rejet
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={closeReject}
                      >
                        Annuler
                      </Button>
                    </div>
                  </div>
                ) : null}

                {showActions ? (
                  <div className="product-card__actions">
                    <Button
                      type="button"
                      disabled={busyId === p.publicId}
                      onClick={() => void review(p.publicId, "approve")}
                    >
                      Approuver
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      disabled={busyId === p.publicId}
                      onClick={() => openReject(p.publicId)}
                    >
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
