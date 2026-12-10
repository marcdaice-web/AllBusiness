// Mes demandes — création guidée, récapitulatif, filtres et suivi.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  Paperclip,
  PlusCircle,
  Search,
  X,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  catalogApi,
  requestsApi,
  type CatalogNode,
  type RequestItem,
} from '../../api/endpoints';
import {
  CAlert,
  CMobileCard,
  CEmpty,
  CModal,
  CPageHead,
  CSpinner,
  StatusBadge,
  errorMessage,
  formatDate,
  formatFcfa,
  labelFor,
} from './client-ui';
import { dateRangeError, todayInputDate } from '../../common/format';

interface FormState {
  title: string;
  description: string;
  sectorId: string;
  subsectorId: string;
  city: string;
  workMode: string;
  availability: string;
  startDate: string;
  endDate: string;
  budget: string;
  constraints: string;
  contactPhone: string;
  providerName: string;
  productName: string;
  sellerName: string;
}

const EMPTY_FORM: FormState = {
  title: '', description: '', sectorId: '', subsectorId: '', city: '', workMode: '', availability: '',
  startDate: '', endDate: '', budget: '', constraints: '', contactPhone: '',
  providerName: '', productName: '', sellerName: '',
};

const STATUSES = ['submitted', 'in_review', 'assigned', 'mission_created', 'closed', 'cancelled'];
export function ClientRequestsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const [items, setItems] = useState<RequestItem[]>([]);
  const [sectors, setSectors] = useState<CatalogNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [filters, setFilters] = useState({
    q: params.get('reference') ?? '',
    status: params.get('statut') ?? '',
    sector: '',
  });
  const [creating, setCreating] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [files, setFiles] = useState<File[]>([]);
  const [createError, setCreateError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [prefillCategory, setPrefillCategory] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await requestsApi.list({ page: 1, pageSize: 100 });
      setItems(Array.isArray(res) ? res : res.items ?? []);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Vos demandes sont momentanément indisponibles.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    void catalogApi.sectors()
      .then((tree) => setSectors(Array.isArray(tree) ? tree.filter((s) => s.status === 'active') : []))
      .catch(() => undefined);
  }, []);

  // Ouverture depuis la recherche d'un prestataire ou un produit.
  useEffect(() => {
    if (params.get('nouvelle') !== '1') return;
    const category = Number(params.get('categorieId') ?? '');
    setForm({
      ...EMPTY_FORM,
      title: params.get('titre') ?? '',
      description: params.get('description') ?? '',
      city: params.get('lieu') ?? '',
      constraints: params.get('commentaire') ?? '',
      providerName: params.get('prestataire') ?? '',
      productName: params.get('produit') ?? '',
      sellerName: params.get('vendeur') ?? '',
    });
    setStep(1);
    setCreating(true);
    if (Number.isFinite(category) && category > 0) setPrefillCategory(category);
  }, [params]);

  // Rattache la catégorie transmise au secteur et au sous-secteur correspondants.
  useEffect(() => {
    if (!prefillCategory || sectors.length === 0) return;
    for (const sector of sectors) {
      if (sector.id === prefillCategory) {
        setForm((f) => ({ ...f, sectorId: String(sector.id) }));
        setPrefillCategory(null);
        return;
      }
      const child = sector.children?.find((c) => c.id === prefillCategory);
      if (child) {
        setForm((f) => ({ ...f, sectorId: String(sector.id), subsectorId: String(child.id) }));
        setPrefillCategory(null);
        return;
      }
    }
  }, [prefillCategory, sectors]);

  const selectedSector = sectors.find((s) => String(s.id) === form.sectorId) ?? null;

  const visible = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return items.filter((r) => {
      if (filters.status && r.status !== filters.status) return false;
      if (filters.sector && (r.categoryName ?? '') !== filters.sector) return false;

      if (q) {
        const haystack = `${r.reference} ${r.publicId} ${r.title} ${r.description} ${r.categoryName ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [items, filters]);

  const sectorOptions = useMemo(
    () => Array.from(new Set(items.map((r) => r.categoryName).filter((v): v is string => Boolean(v)))).sort(),
    [items],
  );

  const resetFilters = () => setFilters({ q: '', status: '', sector: '' });

  // Fermeture du formulaire : le bouton X et « Annuler » ne font que fermer.
  // Aucune soumission, aucune redirection vers une autre rubrique.
  const resetForm = () => {
    setForm(EMPTY_FORM);
    setFiles([]);
    setCreateError('');
    setStep(1);
    setCreating(false);
    setPrefillCategory(null);
  };

  const closeForm = () => {
    resetForm();
    const from = (location.state as { from?: string } | null)?.from;
    if (from) {
      navigate(from, { replace: true });
      return;
    }
    // Retire seulement les paramètres d'ouverture, sans changer de rubrique.
    if (params.get('nouvelle') === '1') {
      navigate(location.pathname, { replace: true });
    }
  };

  // Nouvelles demandes : dates futures et fin strictement postérieure au début.
  const dateError = dateRangeError(form.startDate, form.endDate, { label: 'demande' });
  const today = todayInputDate();

  const stepOneValid =
    form.title.trim().length >= 4 &&
    form.description.trim().length >= 10 &&
    Boolean(form.sectorId) &&
    Boolean(form.subsectorId) &&
    form.city.trim().length >= 2 &&
    !dateError;

  const submit = async () => {
    setCreateError('');
    if (!stepOneValid) {
      setCreateError('Complétez les informations obligatoires avant de soumettre.');
      setStep(1);
      return;
    }
    setSubmitting(true);
    try {
      const extra = [
        form.constraints.trim(),
        form.city.trim() ? `Ville : ${form.city.trim()}` : '',
        form.workMode ? `Mode de travail : ${form.workMode}` : '',
        form.availability.trim() ? `Disponibilités : ${form.availability.trim()}` : '',
        form.providerName ? `Prestataire souhaité : ${form.providerName}` : '',
        form.productName ? `Produit : ${form.productName}${form.sellerName ? ` (vendeur ${form.sellerName})` : ''}` : '',
      ].filter(Boolean).join('\n');
      const created = await requestsApi.create({
        title: form.title.trim(),
        description: form.description.trim(),
        location: form.city.trim(),
        categoryId: Number(form.subsectorId || form.sectorId),
        ...(form.startDate ? { desiredStartDate: form.startDate } : {}),
        ...(form.endDate ? { desiredEndDate: form.endDate } : {}),
        ...(form.budget && Number(form.budget) > 0 ? { budgetFcfa: Number(form.budget) } : {}),
        ...(extra ? { constraintsText: extra.slice(0, 1000) } : {}),
        ...(form.contactPhone.trim() ? { contactPhone: form.contactPhone.trim() } : {}),
      });
      for (const file of files) {
        await requestsApi.uploadAttachment(created.publicId, file).catch(() => undefined);
      }
      resetForm();
      setInfo(`Demande enregistrée. Référence : ${created.reference || created.publicId}.`);
      await load();
      navigate(`/espace-entreprise/demandes/${created.publicId}`);
    } catch (err) {
      setCreateError(err instanceof ApiError ? `${err.message}` : "La création de la demande a échoué.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <CPageHead
        eyebrow="Dossiers"
        title="Mes demandes"
        subtitle="Créez une demande, joignez vos pièces et suivez chaque étape du traitement par l'agent responsable."
        actions={<button type="button" className="cp-btn cp-btn--white" onClick={() => { setStep(1); setCreating(true); }}><PlusCircle size={16} /> Nouvelle demande</button>}
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {info ? <CAlert kind="success">{info}</CAlert> : null}

      <section className="cp-toolbar" aria-label="Filtres des demandes">
        <label className="cp-field cp-field--wide">
          <span>Rechercher par référence</span>
          <span className="cp-search">
            <Search size={15} />
            <input className="cp-input" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="REQ-…, objet…" />
          </span>
        </label>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">Tous les statuts</option>
            {STATUSES.map((s) => <option key={s} value={s}>{labelFor('request', s)}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Secteur</span>
          <select className="cp-select" value={filters.sector} onChange={(e) => setFilters({ ...filters, sector: e.target.value })}>
            <option value="">Tous les secteurs</option>
            {sectorOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>

        <div className="cp-toolbar__actions">
          <button type="button" className="cp-btn cp-btn--secondary cp-toolbar__reset" onClick={resetFilters}><X size={15} /> Réinitialiser</button>
        </div>
      </section>

      <div className="cp-between" style={{ marginBottom: 10 }}>
        <span className="cp-hint">{visible.length} demande{visible.length > 1 ? 's' : ''} affichée{visible.length > 1 ? 's' : ''}</span>
        <span className="cp-hint">Une demande envoyée est traitée par l'équipe ALL BUSINESS.</span>
      </div>

      {loading ? <CSpinner label="Chargement de vos demandes…" /> : null}
      {!loading && visible.length === 0 ? <CEmpty icon={FileText}>Aucune demande ne correspond à ces filtres.</CEmpty> : null}

      {!loading && visible.length > 0 ? (
        <>
          <div className="cp-table-wrap">
            <table className="cp-table">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Objet</th>
                  <th>Date de soumission</th>
                  <th>Secteur</th>
                  <th>Agent responsable</th>
                  <th>Statut</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.publicId}>
                    <td className="is-ref">{r.reference || r.publicId}</td>
                    <td>
                      <div className="is-strong">{r.title}</div>
                      <div className="cp-hint" style={{ marginTop: 2 }}>{r.location}</div>
                    </td>
                    <td className="is-muted">{formatDate(r.createdAt)}</td>
                    <td>{r.categoryName || '—'}</td>
                    <td className="is-muted">{r.agentName || 'En attente d’affectation'}</td>
                    <td><StatusBadge status={r.status} label={labelFor('request', r.status)} /></td>
                    <td>
                      <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate(`/espace-entreprise/demandes/${r.publicId}`)}>Ouvrir</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="cp-cards-mobile">
            {visible.map((r) => (
              <CMobileCard
                key={r.publicId}
                reference={r.reference || r.publicId}
                title={r.title}
                badge={<StatusBadge status={r.status} label={labelFor('request', r.status)} />}
                meta={<><span>{r.categoryName || 'Secteur —'}</span><span>{formatDate(r.createdAt)}</span></>}
                action={<button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate(`/espace-entreprise/demandes/${r.publicId}`)}>Ouvrir le dossier</button>}
              />
            ))}
          </div>
        </>
      ) : null}

      <CModal
        open={creating}
        title="Nouvelle demande de service"
        subtitle={step === 1 ? 'Étape 1 sur 2 — votre besoin' : 'Étape 2 sur 2 — récapitulatif'}
        size="lg"
        onClose={closeForm}
        footer={
          <div className="cp-between" style={{ width: '100%' }}>
            <div className="cp-row">
              {step === 2 ? (
                <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setStep(1)}><ArrowLeft size={15} /> Modifier</button>
              ) : null}
            </div>
            <div className="cp-row">
              <button type="button" className="cp-btn cp-btn--ghost" onClick={closeForm}>Annuler</button>
              {step === 1 ? (
                <button type="button" className="cp-btn cp-btn--primary" disabled={!stepOneValid} onClick={() => setStep(2)}>
                  Continuer <ArrowRight size={15} />
                </button>
              ) : (
                <button type="button" className="cp-btn cp-btn--primary" disabled={submitting} onClick={() => void submit()}>
                  {submitting ? 'Envoi…' : 'Soumettre la demande'}
                </button>
              )}
            </div>
          </div>
        }
      >
        {createError ? <CAlert kind="error">{createError}</CAlert> : null}

        {step === 1 ? (
          <form onSubmit={(e) => { e.preventDefault(); if (stepOneValid) setStep(2); }}>
            <div className="cp-form-section">
              <h3>1. Le besoin</h3>
              <label className="cp-field">
                <span>Objet de la demande *</span>
                <input className="cp-input" maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex. : Installation électrique d'un local commercial" required />
              </label>
              <label className="cp-field">
                <span>Description précise du besoin * ({form.description.trim().length}/5000)</span>
                <textarea className="cp-textarea" rows={5} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Décrivez les travaux, le matériel attendu, les contraintes et le résultat souhaité (10 caractères minimum)." required />
              </label>
            </div>

            <div className="cp-form-section">
              <h3>2. Secteur d'activité et lieu d'intervention</h3>
              <div className="cp-form-grid">
                <label className="cp-field">
                  <span>Secteur d'activité *</span>
                  <select className="cp-select" value={form.sectorId} onChange={(e) => setForm({ ...form, sectorId: e.target.value, subsectorId: '' })} required>
                    <option value="">Choisir un secteur</option>
                    {sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label className="cp-field">
                  <span>Sous-secteur / service *</span>
                  <select className="cp-select" value={form.subsectorId} onChange={(e) => setForm({ ...form, subsectorId: e.target.value })} disabled={!selectedSector} required>
                    <option value="">{selectedSector ? 'Choisir un sous-secteur' : 'Choisissez un secteur'}</option>
                    {selectedSector?.children?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="cp-field">
                  <span>Ville *</span>
                  <input className="cp-input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Brazzaville" required />
                </label>
                <label className="cp-field">
                  <span>Mode de travail du prestataire</span>
                  <select className="cp-select" value={form.workMode} onChange={(e) => setForm({ ...form, workMode: e.target.value })}>
                    <option value="">Indifférent</option>
                    <option value="Freelance">Freelance</option>
                    <option value="Présentiel">Présentiel</option>
                    <option value="Distanciel">Distanciel</option>
                    <option value="Hybride">Hybride (présentiel + distanciel)</option>
                  </select>
                </label>
                <label className="cp-field">
                  <span>Disponibilités souhaitées</span>
                  <input className="cp-input" value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} placeholder="Ex. : soirs et week-ends, dès que possible…" />
                </label>
              </div>
            </div>

            <div className="cp-form-section">
              <h3>3. Dates, budget et informations complémentaires</h3>
              <div className="cp-form-grid">
                <label className="cp-field">
                  <span>Début souhaité</span>
                  <input type="date" className="cp-input" min={today} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
                </label>
                <label className="cp-field">
                  <span>Fin souhaitée</span>
                  <input type="date" className="cp-input" min={today} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
                </label>
                <label className="cp-field">
                  <span>Budget indicatif (FCFA)</span>
                  <input type="number" min={0} className="cp-input" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} placeholder="Ex. : 250000" />
                </label>
                <label className="cp-field">
                  <span>Téléphone de contact</span>
                  <input className="cp-input" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} placeholder="+242 06 000 00 00" />
                </label>
              </div>
              {dateError ? <CAlert kind="warning">{dateError}</CAlert> : null}
              <label className="cp-field">
                <span>Informations complémentaires</span>
                <textarea className="cp-textarea" rows={3} value={form.constraints} onChange={(e) => setForm({ ...form, constraints: e.target.value })} placeholder="Contraintes d'accès, horaires, matériel fourni…" />
              </label>
              <label className="cp-field">
                <span><Paperclip size={13} style={{ verticalAlign: '-2px' }} /> Documents et photos utiles</span>
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                  style={{ padding: 8 }}
                />
              </label>
              {files.length > 0 ? (
                <div className="cp-provider-card__meta">
                  {files.map((f) => <span key={`${f.name}-${f.size}`} className="cp-tag"><Paperclip size={10} /> {f.name}</span>)}
                </div>
              ) : <p className="cp-hint">PNG, JPEG, WebP ou PDF — 8 Mo maximum par fichier.</p>}
            </div>

            {form.providerName || form.productName ? (
              <CAlert kind="info">
                Demande rattachée à : {[form.providerName && `prestataire ${form.providerName}`, form.productName && `produit « ${form.productName} »`, form.sellerName && `vendeur ${form.sellerName}`].filter(Boolean).join(' · ')}.
              </CAlert>
            ) : null}
          </form>
        ) : (
          <div>
            <div className="cp-form-section">
              <h3>Récapitulatif de la demande</h3>
              <div className="cp-kv"><span>Objet</span><strong>{form.title}</strong></div>
              <div className="cp-kv"><span>Secteur</span><strong>{selectedSector?.name ?? '—'}{form.subsectorId ? ` · ${selectedSector?.children?.find((c) => String(c.id) === form.subsectorId)?.name ?? ''}` : ''}</strong></div>
              <div className="cp-kv"><span>Ville</span><strong>{form.city || '—'}</strong></div>
              <div className="cp-kv"><span>Mode de travail</span><strong>{form.workMode || 'Indifférent'}</strong></div>
              <div className="cp-kv"><span>Disponibilités</span><strong>{form.availability || '—'}</strong></div>
              <div className="cp-kv"><span>Dates souhaitées</span><strong>{form.startDate ? formatDate(form.startDate) : 'Non précisées'}{form.endDate ? ` → ${formatDate(form.endDate)}` : ''}</strong></div>
              <div className="cp-kv"><span>Budget indicatif</span><strong>{form.budget ? formatFcfa(Number(form.budget)) : 'À définir avec l’agent'}</strong></div>
              <div className="cp-kv"><span>Téléphone</span><strong>{form.contactPhone || 'Non précisé'}</strong></div>
              <div className="cp-kv"><span>Pièces jointes</span><strong>{files.length} fichier(s)</strong></div>
            </div>
            <div className="cp-form-section">
              <h3>Description</h3>
              <p style={{ whiteSpace: 'pre-wrap', fontSize: 13.2 }}>{form.description}</p>
              {form.constraints ? <p className="cp-hint" style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>{form.constraints}</p> : null}
            </div>
            <CAlert kind="info">
              Après soumission, une référence unique est générée. Vous pourrez suivre chaque étape et échanger avec l'agent responsable depuis « Mes demandes ».
            </CAlert>
          </div>
        )}
      </CModal>
    </>
  );
}
