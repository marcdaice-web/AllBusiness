// Gestion des publicités — administrateur principal : ajout, modification,
// suppression et pilotage de l'affichage des publicités de la page de présentation.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { adsApi, catalogApi, type AdItem, type AdPricingOption, type AdStats, type AdType } from '../../api/endpoints';
import { Alert, Badge, Button, DataTable, Empty, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../../components/ui';
import {
  ArrowLeft, CalendarX, Clock3, Download, Eye, EyeOff, Pencil, PlayCircle, Plus, Power, Trash2, Wallet,
} from 'lucide-react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import './ads-management.css';
import './admin-space.css';

const TYPE_LABEL: Record<AdType, string> = {
  banner: 'Bannière',
  featured: 'Mise en avant',
  targeted: 'Ciblée',
};

const STATUS_META: Record<string, { label: string; kind: 'active' | 'warning' | 'danger' | 'neutral' }> = {
  pending_payment: { label: 'À payer', kind: 'warning' },
  awaiting_review: { label: 'En attente de validation', kind: 'warning' },
  published: { label: 'Publiée', kind: 'active' },
  rejected: { label: 'Rejetée', kind: 'danger' },
  expired: { label: 'Masquée / expirée', kind: 'neutral' },
};

const EMPTY_FORM = { title: '', message: '', adType: 'banner' as AdType, targetSector: '', durationDays: '7' };
const DEFAULT_PRICING: AdPricingOption[] = [
  { days: 1, amountFcfa: 2_000, label: '1 jour' },
  { days: 7, amountFcfa: 10_000, label: '1 semaine' },
  { days: 14, amountFcfa: 18_000, label: '2 semaines' },
  { days: 30, amountFcfa: 30_000, label: '1 mois' },
];

export function AdsManagementPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<AdItem[]>([]);
  const [stats, setStats] = useState<AdStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'' | 'awaiting_review' | 'pending_payment' | 'published' | 'expired'>('');
  const [sectors, setSectors] = useState<{ id: number; name: string }[]>([]);

  useAutoDismiss(info, setInfo);

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdItem | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<AdItem | null>(null);
  const [deletePwd, setDeletePwd] = useState('');
  const [showDeletePwd, setShowDeletePwd] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Grille tarifaire et durées de diffusion : définies par l'administrateur.
  const [pricing, setPricing] = useState<AdPricingOption[]>(DEFAULT_PRICING);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [pricingDraft, setPricingDraft] = useState<AdPricingOption[]>(DEFAULT_PRICING);
  const [pricingError, setPricingError] = useState('');
  const [pricingBusy, setPricingBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, s, price] = await Promise.all([
        adsApi.all(),
        adsApi.stats().catch(() => null),
        adsApi.pricing().catch(() => null),
      ]);
      setRows(Array.from(list));
      setStats(s);
      if (price?.options?.length) setPricing(price.options);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Publicités indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void catalogApi.sectors()
      .then((tree) => setSectors(tree.map((s) => ({ id: s.id, name: s.name }))))
      .catch(() => setSectors([]));
  }, []);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setEditing(null);
    setCreating(true);
  };

  const openEdit = (ad: AdItem) => {
    setForm({
      title: ad.title,
      message: ad.message,
      adType: ad.adType,
      targetSector: ad.targetSector ?? '',
      durationDays: String(ad.durationDays ?? 7) as '1' | '7' | '30',
    });
    setFormError('');
    setCreating(false);
    setEditing(ad);
  };

  const closeForm = () => {
    setCreating(false);
    setEditing(null);
    setFormError('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.title.trim().length < 3) { setFormError('Le titre est requis (3 caractères minimum).'); return; }
    if (form.message.trim().length < 5) { setFormError('Le message publicitaire est requis.'); return; }
    if (form.adType === 'targeted' && !form.targetSector) { setFormError('Choisissez le secteur visé.'); return; }
    setSaving(true);
    setFormError('');
    try {
      const body = {
        title: form.title.trim(),
        message: form.message.trim(),
        adType: form.adType,
        ...(form.adType === 'targeted' ? { targetSector: form.targetSector } : {}),
        durationDays: Number(form.durationDays),
      };
      if (editing) {
        await adsApi.update(editing.publicId, body);
        setInfo('Publicité modifiée.');
      } else {
        await adsApi.adminCreate(body);
        setInfo('Publicité créée et publiée sur la page de présentation.');
      }
      closeForm();
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Enregistrement refusé.');
    } finally {
      setSaving(false);
    }
  };

  const toggleVisibility = async (ad: AdItem) => {
    setBusyId(ad.publicId);
    setError('');
    setInfo('');
    try {
      const visible = ad.status !== 'published';
      await adsApi.update(ad.publicId, { visible, durationDays: ad.durationDays ?? 7 });
      setInfo(visible ? `Publicité « ${ad.title} » affichée.` : `Publicité « ${ad.title} » masquée.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Changement d’affichage refusé.');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setError('');
    try {
      await adsApi.remove(deleting.publicId, deletePwd);
      setInfo('Publicité supprimée.');
      setDeleting(null);
      setDeletePwd('');
      setShowDeletePwd(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression refusée.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const counters = useMemo(() => ([
    { key: 'awaiting_review' as const, label: 'À valider', value: stats?.awaitingReview ?? 0, icon: Clock3, tone: 'amber', hint: 'Publicités soumises' },
    { key: 'pending_payment' as const, label: 'Paiement attendu', value: stats?.pendingPayment ?? 0, icon: Wallet, tone: 'violet', hint: 'Traitement financier' },
    { key: 'published' as const, label: 'En diffusion', value: stats?.published ?? 0, icon: PlayCircle, tone: 'green', hint: 'Visibles et actives' },
    { key: 'expired' as const, label: 'Expirées', value: stats?.expired ?? 0, icon: CalendarX, tone: 'red', hint: 'Masquées ou terminées' },
  ]), [stats]);

  const filteredRows = useMemo(
    () => rows.filter((ad) => !statusFilter || ad.status === statusFilter),
    [rows, statusFilter],
  );

  /** Export des tarifs et durées : CSV lisible dans Excel et LibreOffice. */
  const exportPricing = () => {
    const lines = [
      ['Durée (jours)', 'Libellé', 'Montant (FCFA)'],
      ...pricing.map((p) => [String(p.days), p.label, String(p.amountFcfa)]),
    ];
    const csv = `\uFEFF${lines.map((line) => line.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';')).join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'all-business-tarifs-publicites.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <Spinner label="Chargement des publicités…" />;

  return (
    <>
      <PageHeader
        title="Gestion des publicités"
        subtitle="Publicités affichées sur la page de présentation : création, modification, suppression et pilotage de l’affichage."
      >
        <Button
          variant="secondary"
          className="adm-back-btn"
          onClick={() => navigate('/publications')}
        >
          <ArrowLeft size={16} /> Retour
        </Button>
        <Button onClick={openCreate}><Plus size={16} /> Nouvelle publicité</Button>
        <Button
          variant="secondary"
          onClick={() => {
            setPricingDraft(pricing.map((p) => ({ ...p })));
            setPricingError('');
            setPricingOpen(true);
          }}
        >
          Tarifs & durées
        </Button>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      <div className="adm-stats" aria-label="Statistiques publicitaires" style={{ marginBottom: 14 }}>
        {counters.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.key}
              type="button"
              className={`adm-stat adm-stat--${c.tone}${statusFilter === c.key ? ' is-active' : ''}`}
              onClick={() => setStatusFilter(statusFilter === c.key ? '' : c.key)}
            >
              <span className="adm-stat__icon"><Icon size={18} /></span>
              <strong className="adm-stat__value">{c.value.toLocaleString('fr-FR')}</strong>
              <span className="adm-stat__label">{c.label}</span>
              <span className="adm-stat__foot">{c.hint}</span>
            </button>
          );
        })}
      </div>

      {filteredRows.length === 0 ? (
        <Empty>{statusFilter ? 'Aucune publicité pour ce badge.' : 'Aucune publicité — créez la première.'}</Empty>
      ) : (
        <DataTable
          columns={[
            { key: 'title', header: 'Publicité' },
            { key: 'type', header: 'Type' },
            { key: 'owner', header: 'Annonceur' },
            { key: 'period', header: 'Affichage' },
            { key: 'status', header: 'Statut' },
            { key: 'impressions', header: 'Vues' },
            { key: 'actions', header: 'Actions' },
          ]}
          rows={filteredRows.map((ad) => {
            const meta = STATUS_META[ad.status] ?? { label: ad.status, kind: 'neutral' as const };
            const isVisible = ad.status === 'published';
            return [
              <div>
                <strong>{ad.title}</strong>
                <div style={{ fontSize: 12, color: 'var(--cl-muted)', marginTop: 2 }}>
                  {ad.message.length > 90 ? `${ad.message.slice(0, 90)}…` : ad.message}
                </div>
              </div>,
              ad.adType === 'targeted' ? `${TYPE_LABEL[ad.adType]} · ${ad.targetSector ?? '—'}` : TYPE_LABEL[ad.adType],
              ad.owner?.name ?? 'Compte ALL BUSINESS',
              ad.startsAt
                ? `Du ${new Date(ad.startsAt).toLocaleDateString('fr-FR')} au ${new Date(ad.endsAt ?? ad.startsAt).toLocaleDateString('fr-FR')}`
                : `Durée ${ad.durationDays ?? 7} j`,
              <Badge status={meta.kind} label={meta.label} />,
              ad.impressions.toLocaleString('fr-FR'),
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Button
                  variant="secondary"
                  className="btn--sm"
                  title={isVisible ? 'Masquer la publicité' : 'Afficher la publicité'}
                  disabled={busyId === ad.publicId}
                  onClick={() => void toggleVisibility(ad)}
                >
                  {isVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                </Button>
                <Button variant="secondary" className="btn--sm" title="Modifier" onClick={() => openEdit(ad)}>
                  <Pencil size={14} />
                </Button>
                <Button variant="danger" className="btn--sm" title="Supprimer" onClick={() => setDeleting(ad)}>
                  <Trash2 size={14} />
                </Button>
              </div>,
            ];
          })}
        />
      )}

      {stats ? (
        <p className="card-note" style={{ marginTop: 10 }}>
          <Power size={12} /> Les publicités publiées expirent automatiquement au terme de leur durée ; le bouton
          œil permet de les masquer ou de les réafficher immédiatement.
        </p>
      ) : null}

      <Modal open={creating || editing !== null} title={editing ? `Modifier — ${editing.title}` : 'Nouvelle publicité'} onClose={closeForm}>
        {formError ? <Alert kind="error">{formError}</Alert> : null}
        <form onSubmit={submit}>
          <Input label="Titre *" value={form.title} onChange={(v) => setForm({ ...form, title: v })} required />
          <Textarea label="Message publicitaire *" value={form.message} onChange={(v) => setForm({ ...form, message: v })} rows={3} />
          <div className="create-grid">
            <Select
              label="Type de diffusion"
              value={form.adType}
              onChange={(v) => setForm({ ...form, adType: v as AdType })}
              options={[
                { value: 'banner', label: 'Bannière simple' },
                { value: 'featured', label: 'Mise en avant' },
                { value: 'targeted', label: 'Ciblée par secteur' },
              ]}
            />
            <Select
              label="Durée d’affichage"
              value={form.durationDays}
              onChange={(v) => setForm({ ...form, durationDays: v })}
              options={pricing.map((p) => ({ value: String(p.days), label: p.label }))}
            />
          </div>
          {form.adType === 'targeted' ? (
            <Select
              label="Secteur visé *"
              value={form.targetSector}
              onChange={(v) => setForm({ ...form, targetSector: v })}
              options={sectors.map((s) => ({ value: s.name, label: s.name }))}
              allowEmpty
              emptyLabel="— Choisir un secteur —"
            />
          ) : null}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <Button type="submit" disabled={saving}>{saving ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Créer et publier'}</Button>
            <Button variant="ghost" onClick={closeForm}>Annuler</Button>
          </div>
        </form>
      </Modal>

      <Modal open={deleting !== null} title={`Supprimer — ${deleting?.title ?? ''}`} onClose={() => { setDeleting(null); setDeletePwd(''); setShowDeletePwd(false); }}>
        <p>Cette publicité sera retirée définitivement de la page de présentation. Confirmer ?</p>
        <div className="field">
          <label htmlFor="ad-delete-password">Mot de passe administrateur *</label>
          <div className="pw-input-row">
            <input
              id="ad-delete-password"
              type={showDeletePwd ? 'text' : 'password'}
              value={deletePwd}
              required
              autoComplete="current-password"
              onChange={(e) => setDeletePwd(e.target.value)}
            />
            <button type="button" className="pw-visibility" onClick={() => setShowDeletePwd((v) => !v)}>
              {showDeletePwd ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <Button variant="danger" disabled={deleteBusy || !deletePwd} onClick={() => void remove()}>
            {deleteBusy ? 'Suppression…' : 'Supprimer définitivement'}
          </Button>
          <Button variant="ghost" onClick={() => { setDeleting(null); setDeletePwd(''); setShowDeletePwd(false); }}>Annuler</Button>
        </div>
      </Modal>

      <Modal open={pricingOpen} title="Tarifs et durées de diffusion" onClose={() => setPricingOpen(false)}>
        <p style={{ marginTop: 0 }}>
          Ces tarifs sont immédiatement visibles dans l’espace vendeur avant tout dépôt de publicité.
        </p>
        {pricingError ? <Alert kind="error">{pricingError}</Alert> : null}
        <div style={{ display: 'grid', gap: 8 }}>
          {pricingDraft.map((option, index) => (
            <div key={index} style={{ display: 'grid', gridTemplateColumns: '90px 1fr 130px 40px', gap: 8, alignItems: 'end' }}>
              <Input
                label="Jours"
                type="number"
                value={String(option.days)}
                onChange={(v) => setPricingDraft((prev) => prev.map((o, i) => (i === index ? { ...o, days: Number(v) || 0 } : o)))}
              />
              <Input
                label="Libellé"
                value={option.label}
                onChange={(v) => setPricingDraft((prev) => prev.map((o, i) => (i === index ? { ...o, label: v } : o)))}
              />
              <Input
                label="Montant (FCFA)"
                type="number"
                value={String(option.amountFcfa)}
                onChange={(v) => setPricingDraft((prev) => prev.map((o, i) => (i === index ? { ...o, amountFcfa: Number(v) || 0 } : o)))}
              />
              <Button
                variant="ghost"
                title="Retirer cette formule"
                disabled={pricingDraft.length <= 1}
                onClick={() => setPricingDraft((prev) => prev.filter((_, i) => i !== index))}
              >
                <Trash2 size={14} />
              </Button>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <Button variant="secondary" onClick={exportPricing}>
            <Download size={14} /> Exporter les tarifs
          </Button>
          <Button
            variant="secondary"
            disabled={pricingDraft.length >= 6}
            onClick={() => setPricingDraft((prev) => [...prev, { days: 14, amountFcfa: 20_000, label: '14 jours' }])}
          >
            <Plus size={14} /> Ajouter une formule
          </Button>
          <Button
            disabled={pricingBusy}
            onClick={() => {
              setPricingError('');
              if (pricingDraft.some((o) => o.days < 1 || o.amountFcfa <= 0 || !o.label.trim())) {
                setPricingError('Chaque formule doit avoir une durée, un libellé et un montant positifs.');
                return;
              }
              setPricingBusy(true);
              adsApi.savePricing(pricingDraft.map((o) => ({ ...o, days: Number(o.days), amountFcfa: Number(o.amountFcfa), label: o.label.trim() })))
                .then((res) => {
                  setPricing(res.options);
                  setPricingOpen(false);
                  setInfo('Grille tarifaire mise à jour — visible dans l’espace vendeur.');
                })
                .catch((err) => setPricingError(err instanceof ApiError ? err.message : 'Mise à jour refusée.'))
                .finally(() => setPricingBusy(false));
            }}
          >
            {pricingBusy ? 'Enregistrement…' : 'Enregistrer la grille'}
          </Button>
        </div>
      </Modal>
    </>
  );
}
