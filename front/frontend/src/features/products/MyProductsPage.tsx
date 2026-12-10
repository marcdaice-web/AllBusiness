// « Mes produits » (5.1 — profil Vendeur) : dépôt et modification des publications.
// Consigne du 06/11 : biens variés (dont voitures), origine déclarée du bien,
// prix initial + prix promotionnel facultatif, visuel téléversé.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/client';
import { catalogApi, productsApi, type CatalogNode, type ProductItem } from '../../api/endpoints';
import { formatDateTime, formatFcfa } from '../../common/format';
import { Alert, Badge, Button, Empty, PageHeader, Spinner } from '../../components/ui';
import './products.css';

const EMPTY = {
  name: '',
  description: '',
  price: '',
  promo: '',
  ownership: 'shop' as ProductOwnership,
  sectorId: '',
  subsectorId: '',
  imageUrl: '',
};

type ProductOwnership = 'personal' | 'shop' | 'other';

const OWNERSHIP_LABELS: Record<ProductOwnership, string> = {
  personal: 'Bien personnel',
  shop: 'Boutique / activité commerciale',
  other: 'Autre bien autorisé',
};

const STATUS_LABELS: Record<string, { label: string; badge: 'active' | 'warning' | 'danger' | 'neutral' }> = {
  pending_review: { label: 'En attente de validation', badge: 'warning' },
  published: { label: 'Approuvée — visible', badge: 'active' },
  rejected: { label: 'Rejetée', badge: 'danger' },
  draft: { label: 'Brouillon', badge: 'neutral' },
  archived: { label: 'Archivée', badge: 'neutral' },
};

function findCategory(tree: CatalogNode[], id: number): { root: CatalogNode; child?: CatalogNode } | null {
  for (const root of tree) {
    if (root.id === id) return { root };
    const child = root.children?.find((c) => c.id === id);
    if (child) return { root, child };
  }
  return null;
}

export function MyProductsPage() {
  const [rows, setRows] = useState<ProductItem[]>([]);
  const [sectors, setSectors] = useState<CatalogNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, tree] = await Promise.all([productsApi.mine(), productsApi.categories()]);
      setRows(Array.isArray(res) ? res : []);
      setSectors(Array.isArray(tree) ? tree.filter((s) => s.status === 'active') : []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Vos publications sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selectedSector = useMemo(
    () => sectors.find((s) => String(s.id) === form.sectorId) ?? null,
    [sectors, form.sectorId],
  );

  const startEdit = (p: ProductItem) => {
    const found = p.categoryId ? findCategory(sectors, p.categoryId) : null;
    setEditing(p.publicId);
    setForm({
      name: p.name,
      description: p.description,
      price: String(p.priceFcfa),
      promo: p.promoPriceFcfa != null ? String(p.promoPriceFcfa) : '',
      ownership: (p.ownership ?? 'shop') as ProductOwnership,
      sectorId: found ? String(found.root.id) : '',
      subsectorId: found?.child ? String(found.child.id) : '',
      imageUrl: p.imageUrl ?? '',
    });
    setFormError('');
    setInfo('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetForm = () => {
    setEditing(null);
    setForm(EMPTY);
    setFormError('');
  };

  const uploadImage = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setFormError('');
    try {
      const res = await productsApi.uploadImage(file);
      setForm((f) => ({ ...f, imageUrl: res.imageUrl }));
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Téléversement de l’image impossible.');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const price = Number(form.price.replace(/\s/g, ''));
    const promo = form.promo.trim() === '' ? null : Number(form.promo.replace(/\s/g, ''));
    if (form.name.trim().length < 2) { setFormError('Indiquez le nom du produit.'); return; }
    if (form.description.trim().length < 2) { setFormError('Décrivez votre produit.'); return; }
    if (!Number.isInteger(price) || price < 0) { setFormError('Le prix initial doit être un nombre entier en FCFA.'); return; }
    if (promo !== null && (!Number.isInteger(promo) || promo < 0)) {
      setFormError('Le prix promotionnel doit être un nombre entier en FCFA.');
      return;
    }
    if (promo !== null && promo >= price) {
      setFormError('Le prix promotionnel doit être inférieur au prix initial.');
      return;
    }

    setBusy(true);
    setInfo('');
    try {
      const categoryId = Number(form.subsectorId || form.sectorId);
      const body = {
        name: form.name.trim(),
        description: form.description.trim(),
        priceFcfa: price,
        promoPriceFcfa: promo,
        imageUrl: form.imageUrl || undefined,
        categoryId: Number.isInteger(categoryId) && categoryId > 0 ? categoryId : undefined,
        ownership: form.ownership,
      };
      if (editing) {
        await productsApi.update(editing, body);
        setInfo('Publication mise à jour — elle repasse en validation de l’administrateur.');
      } else {
        await productsApi.create(body);
        setInfo('Publication déposée. Elle sera visible après validation de l’administrateur.');
      }
      setForm(EMPTY);
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Enregistrement impossible — réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p: ProductItem) => {
    if (!window.confirm(`Retirer « ${p.name} » de vos publications ?`)) return;
    setBusy(true);
    setError('');
    try {
      await productsApi.remove(p.publicId);
      if (editing === p.publicId) resetForm();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Mes produits"
        subtitle="Déposez vos articles : chaque publication est vérifiée par l’administrateur avant d’être visible par les clients."
      />

      {error ? <Alert kind="error">{error}</Alert> : null}

      {formError ? <Alert kind="error">{formError}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      <div className="offer-layout">
        <form className="offer-form" onSubmit={submit} id="offer-form">
          <div className="offer-form__main">
            <section className="card offer-section">
              <header className="offer-section__head">
                <span className="offer-step">1</span>
                <div>
                  <h2>Présentation de l’offre</h2>
                  <p>Un titre clair et une description précise aident les clients à choisir.</p>
                </div>
              </header>
              <label className="field">
                <span>Nom du produit ou de l’offre *</span>
                <input
                  value={form.name} maxLength={120} required
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Ex. : Ciment CPJ 425 — sac de 50 kg"
                />
              </label>
              <label className="field">
                <span>Description *</span>
                <textarea
                  value={form.description} rows={4} maxLength={1000} required
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Qualité, conditionnement, zone de livraison, horaires…"
                />
                <small className="offer-hint">{form.description.length}/1000 caractères</small>
              </label>
            </section>

            <section className="card offer-section">
              <header className="offer-section__head">
                <span className="offer-step">2</span>
                <div>
                  <h2>Tarification</h2>
                  <p>Prix en francs CFA. La promotion est facultative et doit rester inférieure au prix initial.</p>
                </div>
              </header>
              <div className="offer-grid2">
                <label className="field">
                  <span>Prix initial (FCFA) *</span>
                  <input
                    value={form.price} inputMode="numeric" required
                    onChange={(e) => setForm((f) => ({ ...f, price: e.target.value.replace(/[^0-9\s]/g, '') }))}
                    placeholder="Ex. : 7 500"
                  />
                </label>
                <label className="field">
                  <span>Prix promotionnel (FCFA)</span>
                  <input
                    value={form.promo} inputMode="numeric"
                    onChange={(e) => setForm((f) => ({ ...f, promo: e.target.value.replace(/[^0-9\s]/g, '') }))}
                    placeholder="Vide = pas de promotion"
                  />
                </label>
              </div>
              <label className="field">
                <span>Origine du bien *</span>
                <select
                  value={form.ownership}
                  onChange={(e) => setForm((f) => ({ ...f, ownership: e.target.value as ProductOwnership }))}
                >
                  <option value="personal">Il m’appartient personnellement</option>
                  <option value="shop">Il provient de ma boutique / activité commerciale</option>
                  <option value="other">Autre bien que je suis autorisé à commercialiser</option>
                </select>
              </label>
            </section>

            <section className="card offer-section">
              <header className="offer-section__head">
                <span className="offer-step">3</span>
                <div>
                  <h2>Classement et visuel</h2>
                  <p>Rattachez l’offre à un secteur pour être trouvé, puis ajoutez une photo.</p>
                </div>
              </header>
              <div className="offer-grid2">
                <label className="field">
                  <span>Secteur d’activité</span>
                  <select
                    value={form.sectorId}
                    onChange={(e) => setForm((f) => ({ ...f, sectorId: e.target.value, subsectorId: '' }))}
                  >
                    <option value="">— Tous secteurs —</option>
                    {sectors.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Sous-catégorie</span>
                  <select
                    value={form.subsectorId}
                    disabled={!selectedSector}
                    onChange={(e) => setForm((f) => ({ ...f, subsectorId: e.target.value }))}
                  >
                    <option value="">— Choisir —</option>
                    {(selectedSector?.children ?? []).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="offer-image">
                <div className="offer-image__preview">
                  {form.imageUrl ? (
                    <img src={form.imageUrl} alt="Aperçu du produit" />
                  ) : (
                    <div className="offer-image__empty">Aucune image</div>
                  )}
                </div>
                <div className="offer-image__actions">
                  <label className="product-file offer-file">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploading}
                      onChange={(e) => void uploadImage(e.target.files?.[0] ?? null)}
                    />
                    <span>{uploading ? 'Téléversement…' : 'Choisir une image'}</span>
                  </label>
                  {form.imageUrl ? (
                    <Button type="button" variant="secondary" onClick={() => setForm((f) => ({ ...f, imageUrl: '' }))}>
                      Retirer l’image
                    </Button>
                  ) : null}
                  <p className="card-note">PNG, JPEG ou WebP — 5 Mo maximum. Une photo nette augmente vos chances de vente.</p>
                </div>
              </div>
            </section>
          </div>

          <aside className="offer-aside">
            <section className="card offer-preview">
              <h2 className="offer-aside__title">Aperçu client</h2>
              <div className="offer-preview__card">
                <div className="offer-preview__media">
                  {form.imageUrl ? <img src={form.imageUrl} alt="" /> : <span>Visuel de l’offre</span>}
                </div>
                <div className="offer-preview__body">
                  <span className="offer-preview__badge">Brouillon</span>
                  <strong>{form.name.trim() || 'Nom de votre offre'}</strong>
                  <span className="offer-preview__prices">
                    {form.promo.trim() ? (
                      <>
                        <s>{formatFcfa(Number(form.price) || 0)}</s>
                        <b>{formatFcfa(Number(form.promo) || 0)}</b>
                      </>
                    ) : (
                      <b>{formatFcfa(Number(form.price) || 0)}</b>
                    )}
                  </span>
                  <p>{form.description.trim() || 'Votre description apparaîtra ici.'}</p>
                  <small>
                    {selectedSector?.name ?? 'Secteur non précisé'}
                    {form.subsectorId ? ` · ${selectedSector?.children?.find((c) => String(c.id) === form.subsectorId)?.name ?? ''}` : ''}
                  </small>
                </div>
              </div>
            </section>

            <section className="card offer-side-card">
              <h2 className="offer-aside__title">Bon à savoir</h2>
              <ul className="offer-tips">
                <li>Chaque publication est vérifiée par l’administrateur avant d’être visible.</li>
                <li>Une offre en promotion affiche le prix barré côté client.</li>
                <li>Vous pouvez modifier ou retirer votre offre à tout moment.</li>
              </ul>
            </section>

            <section className="card offer-side-card offer-submit">
              <h2 className="offer-aside__title">{editing ? 'Modification' : 'Publication'}</h2>
              <p className="card-note">
                {editing
                  ? 'Après enregistrement, l’offre repasse en validation administrateur.'
                  : 'Après dépôt, l’offre passe en validation administrateur.'}
              </p>
              <Button type="submit" disabled={busy || uploading}>
                {busy ? 'Envoi…' : editing ? 'Enregistrer les modifications' : 'Déposer pour validation'}
              </Button>
              {editing ? (
                <Button type="button" variant="secondary" onClick={resetForm}>Annuler la modification</Button>
              ) : null}
            </section>
          </aside>
        </form>
      </div>

      <div className="offer-list-head">
        <h2>Mes publications</h2>
        <span>{rows.length} offre{rows.length > 1 ? 's' : ''}</span>
      </div>

      {loading ? (
        <Spinner label="Chargement de vos produits..." />
      ) : rows.length === 0 ? (
        <Empty>Aucun produit publié pour le moment — utilisez le formulaire ci-dessus.</Empty>
      ) : (
        <div className="product-grid">
          {rows.map((p) => {
            const st = STATUS_LABELS[p.status] ?? { label: p.status, badge: 'neutral' as const };
            return (
              <article key={p.publicId} className="product-card">
                {p.imageUrl ? (
                  <img src={p.imageUrl} alt={p.name} className="product-card__image" />
                ) : null}
                <div className="product-card__head">
                  <span className="product-card__prices">
                    {p.promoPriceFcfa != null ? (
                      <>
                        <s className="product-card__price-old">{formatFcfa(p.priceFcfa)}</s>
                        <span className="product-card__price">{formatFcfa(p.promoPriceFcfa)}</span>
                      </>
                    ) : (
                      <span className="product-card__price">{formatFcfa(p.priceFcfa)}</span>
                    )}
                  </span>
                  <Badge status={st.badge} label={st.label} />
                </div>
                <h3 className="product-card__name">{p.name}</h3>
                <p className="product-card__desc">{p.description}</p>
                <span className="product-card__seller">
                  {p.categoryName ? `${p.categoryName} · ` : ''}
                  {OWNERSHIP_LABELS[(p.ownership ?? 'shop') as ProductOwnership]}
                </span>
                <span className="product-card__seller">Déposé le {formatDateTime(p.createdAt ?? null)}</span>
                {p.reviewReason ? (
                  <p className="card-note" style={{ color: '#b45309' }}>
                    Retour de l’administrateur : {p.reviewReason}
                  </p>
                ) : p.status === 'published' ? (
                  <p className="card-note" style={{ color: '#15803d' }}>
                    Publication validée{p.reviewedAt ? ` le ${formatDateTime(p.reviewedAt)}` : ''} — visible par les clients.
                  </p>
                ) : null}
                <div className="product-card__actions">
                  <Button type="button" variant="secondary" onClick={() => startEdit(p)}>Modifier</Button>
                  <Button type="button" variant="danger" disabled={busy} onClick={() => void remove(p)}>
                    Retirer
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
