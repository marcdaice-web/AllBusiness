// Espace vendeur — formulaire produit dédié (ajout / modification).
// Organisé en cinq sections lisibles : informations générales, photos,
// informations commerciales, stock et livraison. Deux sorties possibles :
// enregistrer en brouillon ou soumettre pour validation.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Camera, ImagePlus, Save, Send, Star, Trash2,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { productsApi, type CatalogNode } from '../../api/endpoints';
import { formatFcfa } from '../../common/format';
import { AgentSpinner } from '../agent-centre-appel/agent-ui';
import { ProductImage } from '../products/ProductImage';
import { findCategory } from './vendeur-product-ui';
import '../client-particulier/client-particulier.css';
import '../agent-centre-appel/agent-centre-appel.css';
import '../operations-manager/operations-manager.css';
import './vendeur.css';
import './vendeur-products.css';

type DeliveryMode = 'home' | 'pickup' | 'both';

type FormState = {
  name: string;
  brand: string;
  categoryId: string;
  subCategoryId: string;
  description: string;
  price: string;
  promo: string;
  stockQuantity: string;
  lowStockThreshold: string;
  available: boolean;
  deliveryMode: DeliveryMode | '';
  deliveryDetails: string;
};

const EMPTY_FORM: FormState = {
  name: '',
  brand: '',
  categoryId: '',
  subCategoryId: '',
  description: '',
  price: '',
  promo: '',
  stockQuantity: '0',
  lowStockThreshold: '5',
  available: true,
  deliveryMode: '',
  deliveryDetails: '',
};

export function VendeurProductForm() {
  const { publicId } = useParams<{ publicId?: string }>();
  const navigate = useNavigate();
  const editing = Boolean(publicId);

  const [sectors, setSectors] = useState<CatalogNode[]>([]);
  const [reference, setReference] = useState('');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [images, setImages] = useState<string[]>([]);
  const [primaryImage, setPrimaryImage] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'draft' | 'submit' | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tree, mine] = await Promise.all([productsApi.categories(), productsApi.mine()]);
      setSectors(Array.isArray(tree) ? tree.filter((s) => s.status === 'active') : []);
      if (publicId) {
        const product = (Array.isArray(mine) ? mine : []).find((p) => p.publicId === publicId);
        if (!product) {
          setError('Produit introuvable dans vos publications.');
        } else {
          const found = findCategory(Array.isArray(tree) ? tree : [], product.categoryId);
          setReference(product.publicId);
          setForm({
            name: product.name,
            brand: product.brand ?? '',
            categoryId: found ? String(found.root.id) : '',
            subCategoryId: found?.child ? String(found.child.id) : '',
            description: product.description,
            price: String(product.priceFcfa ?? ''),
            promo: product.promoPriceFcfa != null ? String(product.promoPriceFcfa) : '',
            stockQuantity: String(product.stockQuantity ?? 0),
            lowStockThreshold: String(product.lowStockThreshold ?? 5),
            available: product.availability !== 'out_of_stock',
            deliveryMode: (product.deliveryMode as DeliveryMode | null) ?? '',
            deliveryDetails: product.deliveryDetails ?? '',
          });
          const gallery = Array.isArray(product.gallery) ? product.gallery.filter(Boolean) : [];
          const all = product.imageUrl && !gallery.includes(product.imageUrl)
            ? [product.imageUrl, ...gallery]
            : gallery;
          setImages(all);
          setPrimaryImage(product.imageUrl ?? all[0] ?? '');
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Formulaire indisponible.');
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => { void load(); }, [load]);

  const selectedCategory = useMemo(
    () => sectors.find((s) => String(s.id) === form.categoryId) ?? null,
    [sectors, form.categoryId],
  );

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const upload = async (file: File | null, replaceUrl?: string) => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const res = await productsApi.uploadImage(file);
      const url = res.imageUrl;
      setImages((list) => {
        if (replaceUrl) {
          const next = list.map((item) => (item === replaceUrl ? url : item));
          if (primaryImage === replaceUrl) setPrimaryImage(url);
          return Array.from(new Set(next));
        }
        const next = [...list, url];
        if (!primaryImage) setPrimaryImage(url);
        return Array.from(new Set(next));
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléversement de la photo impossible.');
    } finally {
      setUploading(false);
    }
  };

  const removeImage = (url: string) => {
    setImages((list) => {
      const next = list.filter((item) => item !== url);
      if (primaryImage === url) setPrimaryImage(next[0] ?? '');
      return next;
    });
  };

  const submit = async (draft: boolean) => {
    setError('');
    const price = Number(form.price.replace(/\s/g, '')) || 0;
    const promo = form.promo.trim() === '' ? null : Number(form.promo.replace(/\s/g, ''));
    const stockQuantity = Number(form.stockQuantity.replace(/\s/g, '')) || 0;
    const threshold = Number(form.lowStockThreshold.replace(/\s/g, '')) || 0;

    if (form.name.trim().length < 2) {
      setError('Indiquez le nom du produit.');
      return;
    }
    if (!draft && form.description.trim().length < 2) {
      setError('Décrivez votre produit avant de le soumettre.');
      return;
    }
    if (!draft && (!Number.isInteger(price) || price <= 0)) {
      setError('Le prix de vente doit être un montant entier supérieur à 0 FCFA.');
      return;
    }
    if (promo !== null && (!Number.isInteger(promo) || promo < 0)) {
      setError('Le prix promotionnel doit être un nombre entier en FCFA.');
      return;
    }
    if (promo !== null && promo >= price) {
      setError('Le prix promotionnel doit être inférieur au prix de vente.');
      return;
    }

    setBusy(draft ? 'draft' : 'submit');
    try {
      const categoryId = Number(form.subCategoryId || form.categoryId);
      const body = {
        name: form.name.trim(),
        brand: form.brand.trim() || null,
        description: form.description.trim(),
        priceFcfa: price,
        promoPriceFcfa: promo,
        imageUrl: primaryImage || undefined,
        gallery: images,
        categoryId: Number.isInteger(categoryId) && categoryId > 0 ? categoryId : undefined,
        stockQuantity,
        lowStockThreshold: threshold,
        availability: form.available ? 'in_stock' as const : 'out_of_stock' as const,
        deliveryMode: form.deliveryMode || null,
        deliveryDetails: form.deliveryDetails.trim() || null,
        draft,
      };
      if (editing && publicId) {
        await productsApi.update(publicId, body);
      } else {
        await productsApi.create(body);
      }
      navigate('/vendeur/products');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible — réessayez.');
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <AgentSpinner label="Chargement du produit…" />;

  return (
    <>
      <header className="vd-page-head vd-form-head">
        <div>
          <button type="button" className="vd-back" onClick={() => navigate('/vendeur/products')}>
            <ArrowLeft size={15} /> Retour
          </button>
          <h1>{editing ? 'Modifier le produit' : 'Ajouter un produit'}</h1>
          <p>
            {editing
              ? 'Après enregistrement, votre produit repasse en validation par l’administrateur.'
              : 'Renseignez les informations de votre produit, puis enregistrez un brouillon ou soumettez-le pour validation.'}
          </p>
        </div>
      </header>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}

      <form
        className="vd-form"
        onSubmit={(e) => { e.preventDefault(); void submit(false); }}
      >
        <section className="cp-card vd-form-card">
          <div className="vd-form-card__head">
            <span className="vd-form-step">1</span>
            <div>
              <h2>Informations générales</h2>
              <p>Un titre clair et une description précise aident les clients à choisir.</p>
            </div>
          </div>
          <div className="vd-form-card__body">
            <div className="cp-form-grid">
              <label className="cp-field">
                <span>Nom du produit *</span>
                <input
                  className="cp-input"
                  value={form.name}
                  maxLength={120}
                  placeholder="Ex. : Ciment CPJ 425 — sac de 50 kg"
                  onChange={(e) => update('name', e.target.value)}
                />
              </label>
              <label className="cp-field">
                <span>Marque (si applicable)</span>
                <input
                  className="cp-input"
                  value={form.brand}
                  maxLength={120}
                  placeholder="Ex. : Dangote"
                  onChange={(e) => update('brand', e.target.value)}
                />
              </label>
              <label className="cp-field">
                <span>Catégorie</span>
                <select
                  className="cp-select"
                  value={form.categoryId}
                  onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value, subCategoryId: '' }))}
                >
                  <option value="">— Choisir —</option>
                  {sectors.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </label>
              <label className="cp-field">
                <span>Sous-catégorie</span>
                <select
                  className="cp-select"
                  value={form.subCategoryId}
                  disabled={!selectedCategory}
                  onChange={(e) => update('subCategoryId', e.target.value)}
                >
                  <option value="">— Choisir —</option>
                  {(selectedCategory?.children ?? []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="cp-field">
              <span>Description *</span>
              <textarea
                className="cp-textarea"
                rows={4}
                maxLength={1000}
                value={form.description}
                placeholder="Qualité, conditionnement, zone de livraison, horaires…"
                onChange={(e) => update('description', e.target.value)}
              />
              <small className="cp-hint">{form.description.length}/1000 caractères</small>
            </label>
          </div>
        </section>

        <section className="cp-card vd-form-card">
          <div className="vd-form-card__head">
            <span className="vd-form-step">2</span>
            <div>
              <h2>Photos</h2>
              <p>Ajoutez plusieurs photos, choisissez l’image principale et remplacez-les si besoin.</p>
            </div>
          </div>
          <div className="vd-form-card__body">
            <div className="vd-photos">
              {images.map((url) => (
                <div key={url} className={`vd-photo${primaryImage === url ? ' is-primary' : ''}`}>
                  <div className="vd-photo__media">
                    <ProductImage src={url} alt="Photo du produit" />
                    {primaryImage === url ? <span className="vd-photo__tag"><Star size={11} /> Principale</span> : null}
                  </div>
                  <div className="vd-photo__actions">
                    {primaryImage !== url ? (
                      <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setPrimaryImage(url)}>
                        <Star size={12} /> Définir principale
                      </button>
                    ) : (
                      <span className="cp-hint">Image principale</span>
                    )}
                    <label className="cp-btn cp-btn--ghost cp-btn--sm vd-photo__file">
                      <Camera size={12} /> Remplacer
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={uploading}
                        onChange={(e) => void upload(e.target.files?.[0] ?? null, url)}
                      />
                    </label>
                    <button
                      type="button"
                      className="cp-btn cp-btn--ghost cp-btn--sm vd-photo__remove"
                      onClick={() => removeImage(url)}
                    >
                      <Trash2 size={12} /> Supprimer
                    </button>
                  </div>
                </div>
              ))}
              {images.length < 6 ? (
                <label className={`vd-photo-add${uploading ? ' is-busy' : ''}`}>
                  <ImagePlus size={22} />
                  <span>{uploading ? 'Téléversement…' : 'Ajouter une photo'}</span>
                  <small>PNG, JPEG ou WebP — 5 Mo max.</small>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={uploading}
                    onChange={(e) => void upload(e.target.files?.[0] ?? null)}
                  />
                </label>
              ) : null}
            </div>
          </div>
        </section>

        <section className="cp-card vd-form-card">
          <div className="vd-form-card__head">
            <span className="vd-form-step">3</span>
            <div>
              <h2>Informations commerciales</h2>
              <p>Prix en francs CFA. La promotion est facultative et doit rester inférieure au prix de vente.</p>
            </div>
          </div>
          <div className="vd-form-card__body vd-form-card__body--grid">
            <label className="cp-field">
              <span>Prix de vente (FCFA) *</span>
              <input
                className="cp-input"
                inputMode="numeric"
                value={form.price}
                placeholder="Ex. : 7 500"
                onChange={(e) => update('price', e.target.value.replace(/[^0-9\s]/g, ''))}
              />
            </label>
            <label className="cp-field">
              <span>Prix promotionnel (FCFA)</span>
              <input
                className="cp-input"
                inputMode="numeric"
                value={form.promo}
                placeholder="Vide = pas de promotion"
                onChange={(e) => update('promo', e.target.value.replace(/[^0-9\s]/g, ''))}
              />
            </label>
            <label className="cp-field">
              <span>Référence</span>
              <input
                className="cp-input"
                value={reference || 'Générée à l’enregistrement'}
                readOnly
              />
            </label>
            {form.promo.trim() && Number(form.promo) < Number(form.price) ? (
              <div className="vd-form-note">
                Prix affiché : <strong>{formatFcfa(Number(form.promo) || 0)}</strong>
                <s>{formatFcfa(Number(form.price) || 0)}</s>
              </div>
            ) : null}
          </div>
        </section>

        <section className="cp-card vd-form-card">
          <div className="vd-form-card__head">
            <span className="vd-form-step">4</span>
            <div>
              <h2>Stock</h2>
              <p>Suivez la quantité disponible et recevez une alerte sous le seuil défini.</p>
            </div>
          </div>
          <div className="vd-form-card__body vd-form-card__body--grid">
            <label className="cp-field">
              <span>Quantité en stock</span>
              <input
                className="cp-input"
                inputMode="numeric"
                value={form.stockQuantity}
                onChange={(e) => update('stockQuantity', e.target.value.replace(/[^0-9]/g, ''))}
              />
            </label>
            <label className="cp-field">
              <span>Seuil d’alerte</span>
              <input
                className="cp-input"
                inputMode="numeric"
                value={form.lowStockThreshold}
                onChange={(e) => update('lowStockThreshold', e.target.value.replace(/[^0-9]/g, ''))}
              />
            </label>
            <label className="cp-field vd-check">
              <span>Disponibilité</span>
              <span className="vd-check__row">
                <input
                  type="checkbox"
                  checked={form.available}
                  onChange={(e) => update('available', e.target.checked)}
                />
                Produit disponible à la vente
              </span>
            </label>
          </div>
        </section>

        <section className="cp-card vd-form-card">
          <div className="vd-form-card__head">
            <span className="vd-form-step">5</span>
            <div>
              <h2>Livraison</h2>
              <p>Indiquez comment le client peut recevoir le produit.</p>
            </div>
          </div>
          <div className="vd-form-card__body">
            <div className="vd-delivery">
              {([
                { value: 'home', label: 'Livraison à domicile' },
                { value: 'pickup', label: 'Retrait à un lieu convenu' },
                { value: 'both', label: 'Livraison ou retrait' },
              ] as const).map((option) => (
                <label key={option.value} className={`vd-delivery__option${form.deliveryMode === option.value ? ' is-active' : ''}`}>
                  <input
                    type="radio"
                    name="delivery"
                    value={option.value}
                    checked={form.deliveryMode === option.value}
                    onChange={() => update('deliveryMode', option.value)}
                  />
                  {option.label}
                </label>
              ))}
              {form.deliveryMode ? (
                <button
                  type="button"
                  className="cp-btn cp-btn--ghost cp-btn--sm"
                  onClick={() => update('deliveryMode', '')}
                >
                  Aucune précision
                </button>
              ) : null}
            </div>
            <label className="cp-field">
              <span>Précisions sur la livraison ou le retrait</span>
              <textarea
                className="cp-textarea"
                rows={3}
                maxLength={500}
                value={form.deliveryDetails}
                placeholder="Zone couverte, frais, délai, adresse de retrait, horaires…"
                onChange={(e) => update('deliveryDetails', e.target.value)}
              />
            </label>
          </div>
        </section>

        <div className="vd-form-actions">
          <button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/vendeur/products')}>
            Annuler
          </button>
          <button
            type="button"
            className="cp-btn cp-btn--secondary"
            disabled={busy !== null || uploading}
            onClick={() => void submit(true)}
          >
            <Save size={15} /> {busy === 'draft' ? 'Enregistrement…' : 'Enregistrer en brouillon'}
          </button>
          <button type="submit" className="cp-btn cp-btn--primary" disabled={busy !== null || uploading}>
            <Send size={15} /> {busy === 'submit' ? 'Envoi…' : 'Soumettre pour validation'}
          </button>
        </div>
      </form>
    </>
  );
}
