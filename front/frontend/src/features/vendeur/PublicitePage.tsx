// PUBLICITÉ / Espace promotion (module du 03/11 — « Réajustement et amélioration »).
// Parcours : déposer une demande → montant présenté (1j = 2 000 / 7j = 10 000 / 30j = 30 000 F)
// → paiement Mobile Money SIMULÉ « DÉMONSTRATION » (jamais une transaction réelle)
// → reçu téléchargeable → validation de l'administrateur principal → publication
// automatique avec date de fin → expiration automatique → statistiques.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import {
  adsApi,
  receiptsApi,
  catalogApi,
  type AdAccessRequest,
  type AdItem,
  type AdStats,
  type AdStatus,
  type AdType,
  type AdPricingOption,
} from '../../api/endpoints';
import { formatFcfa } from '../../common/format';
import { Alert, Badge, Button, Modal, PageHeader, Spinner, Empty } from '../../components/ui';
import './publicite.css';

const STATUS_META: Record<AdStatus, { label: string; kind: 'active' | 'warning' | 'danger' | 'neutral' }> = {
  pending_payment: { label: 'À payer', kind: 'warning' },
  awaiting_review: { label: 'Paiement fait — en validation', kind: 'warning' },
  published: { label: 'Publiée', kind: 'active' },
  rejected: { label: 'Rejetée', kind: 'danger' },
  expired: { label: 'Expirée', kind: 'neutral' },
};

/* Grille par défaut ; l'administrateur peut la modifier (voir adsApi.pricing). */
const DEFAULT_PRICING: AdPricingOption[] = [
  { days: 1, amountFcfa: 2000, label: '1 jour' },
  { days: 7, amountFcfa: 10000, label: '7 jours' },
  { days: 30, amountFcfa: 30000, label: '30 jours' },
];

const EMPTY_FORM = { title: '', message: '', sector: '' };

export function PublicitePage() {
  const { can, user } = useAuth();
  const isReviewer = can('ad.review', 'ad.view_all');
  const canManage = can('ad.manage_own');

  const [mine, setMine] = useState<AdItem[]>([]);
  const [all, setAll] = useState<AdItem[]>([]);
  const [published, setPublished] = useState<AdItem[]>([]);
  const [stats, setStats] = useState<AdStats | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // Formulaire de dépôt
  const [form, setForm] = useState(EMPTY_FORM);
  const [adType, setAdType] = useState<AdType>('banner');
  const [days, setDays] = useState<number>(7);
  const [pricing, setPricing] = useState<AdPricingOption[]>(DEFAULT_PRICING);
  const [sectors, setSectors] = useState<{ id: number; name: string }[]>([]);
  const [formErr, setFormErr] = useState('');

  // Paiement
  const [paying, setPaying] = useState<AdItem | null>(null);
  const [payMethod, setPayMethod] = useState<'MTN' | 'AIRTEL'>('MTN');
  const [payPhone, setPayPhone] = useState('');
  const [payErr, setPayErr] = useState('');
  const [paidResult, setPaidResult] = useState<{ reference: string; receipt: string } | null>(null);

  // Accès publicitaire (Scénario 2) : le vendeur doit être autorisé par l'administration.
  const isVendeur = user?.accountType === 'vendeur';
  const [access, setAccess] = useState<{ request: AdAccessRequest | null; canSubmit: boolean } | null>(null);
  const [accessRequests, setAccessRequests] = useState<AdAccessRequest[]>([]);
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessErr, setAccessErr] = useState('');
  const [accessInfo, setAccessInfo] = useState('');

  // Validation (administrateur)
  const [rejecting, setRejecting] = useState<AdItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const jobs: Promise<void>[] = [];
      jobs.push(adsApi.published().then(setPublished).catch(() => undefined));
      jobs.push(
        adsApi.pricing()
          .then((res) => {
            if (res.options?.length) {
              setPricing(res.options);
              setDays((current) =>
                res.options.some((o) => o.days === current) ? current : res.options[0].days,
              );
            }
          })
          .catch(() => undefined),
      );
      if (canManage) jobs.push(adsApi.mine().then(setMine).catch(() => undefined));
      if (isReviewer) {
        jobs.push(adsApi.all().then(setAll).catch(() => undefined));
        jobs.push(adsApi.stats().then(setStats).catch(() => undefined));
        jobs.push(adsApi.accessRequests().then(setAccessRequests).catch(() => undefined));
      }
      if (isVendeur) jobs.push(adsApi.access().then(setAccess).catch(() => undefined));
      await Promise.all(jobs);
      setLoadErr('');
    } catch (err) {
      setLoadErr(err instanceof ApiError ? err.message : "L'espace promotion est indisponible.");
    } finally {
      setLoading(false);
    }
  }, [canManage, isReviewer, isVendeur]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void catalogApi.sectors().then((res) => {
      setSectors(res.map((s) => ({ id: s.id, name: s.name || '' })));
    }).catch(() => undefined);
  }, []);

  const requestAdAccess = async () => {
    setAccessBusy(true);
    setAccessErr('');
    setAccessInfo('');
    try {
      await adsApi.requestAccess();
      setAccessInfo('Votre demande d’accès publicitaire a été transmise à l’administration.');
      setAccess(await adsApi.access());
    } catch (err) {
      setAccessErr(err instanceof ApiError ? err.message : 'Demande impossible — réessayez.');
    } finally {
      setAccessBusy(false);
    }
  };

  const reviewAdAccess = async (request: AdAccessRequest, action: 'approve' | 'reject') => {
    let reason: string | undefined;
    if (action === 'reject') {
      const entered = window.prompt('Motif du refus (obligatoire) :') ?? '';
      if (entered.trim().length < 3) {
        setAccessErr('Un motif est obligatoire pour refuser l’accès.');
        return;
      }
      reason = entered.trim();
    }
    setAccessBusy(true);
    setAccessErr('');
    try {
      await adsApi.reviewAccess(request.publicId, { action, reason });
      setAccessInfo(
        action === 'approve'
          ? `Accès publicitaire accordé à ${request.owner?.name ?? 'ce vendeur'}.`
          : `Accès publicitaire refusé à ${request.owner?.name ?? 'ce vendeur'}.`,
      );
      setAccessRequests(await adsApi.accessRequests());
    } catch (err) {
      setAccessErr(err instanceof ApiError ? err.message : 'Traitement impossible.');
    } finally {
      setAccessBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    if (form.title.trim().length < 3) { setFormErr('Le titre est requis (3 caractères minimum).'); return; }
    if (form.message.trim().length < 5) { setFormErr('Décrivez votre message publicitaire (5 caractères minimum).'); return; }
    if (adType === 'targeted' && !form.sector) { setFormErr('Choisissez le secteur visé pour une publicité ciblée.'); return; }
    setBusy(true);
    try {
      await adsApi.create({
        title: form.title.trim(),
        message: form.message.trim(),
        adType,
        targetSector: adType === 'targeted' ? form.sector : undefined,
        durationDays: days,
      });
      setForm(EMPTY_FORM);
      setInfo(`Demande déposée — montant à payer : ${formatFcfa(pricing.find((d) => d.days === days)?.amountFcfa ?? 0)}. Effectuez ensuite le paiement Mobile Money.`);
      await load();
    } catch (err) {
      setFormErr(err instanceof ApiError ? err.message : 'Dépôt impossible — réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const openPay = (ad: AdItem) => {
    setPaying(ad);
    setPayErr('');
    setPaidResult(null);
    setPayMethod('MTN');
    setPayPhone((user?.phone ?? '').replace(/\D/g, '') || '');
  };

  const doPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paying) return;
    setPayErr('');
    if (payPhone.replace(/\D/g, '').length < 8) { setPayErr('Numéro Mobile Money trop court.'); return; }
    setBusy(true);
    try {
      const res = await adsApi.pay(paying.publicId, { method: payMethod, phone: payPhone });
      setPaidResult({ reference: res.paymentReference || '', receipt: res.receiptReference || '' });
      setInfo(`SIMULATION DE DÉMONSTRATION enregistrée — aucun argent réel n'a été débité. Reçu ${res.receiptReference}.`);
      await load();
      const refreshed = await adsApi.mine().catch(() => [] as AdItem[]);
      const after = refreshed.find((a) => a.publicId === paying.publicId) ?? null;
      // Positionner la modale sur l'état RÉELLEMENT mis à jour.
      if (after) setPaying(after);
    } catch (err) {
      setPayErr(err instanceof ApiError ? err.message : 'Paiement impossible — réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const approve = async (ad: AdItem) => {
    setBusy(true);
    try {
      await adsApi.review(ad.publicId, { action: 'approve' });
      setInfo(`Publicité « ${ad.title} » publiée — expiration automatique dans ${ad.durationDays ?? 7} jour(s).`);
      await load();
    } catch (err) {
      setLoadErr(err instanceof ApiError ? err.message : 'Publication impossible.');
    } finally { setBusy(false); }
  };

  const doReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejecting) return;
    if (rejectReason.trim().length < 3) { setLoadErr('Un motif est obligatoire pour rejeter.'); return; }
    setBusy(true);
    try {
      await adsApi.review(rejecting.publicId, { action: 'reject', reason: rejectReason.trim() });
      setRejecting(null);
      setRejectReason('');
      setInfo('Demande rejetée — le propriétaire est notifié avec le motif.');
      await load();
    } catch (err) {
      setLoadErr(err instanceof ApiError ? err.message : 'Rejet impossible.');
    } finally { setBusy(false); }
  };

  const price = pricing.find((d) => d.days === days)?.amountFcfa ?? 0;

  /* ---------- Rendu ---------- */
  const banner = (
    <div className="ads-banner">
      {published.length === 0 ? (
        <em>La vitrine accueille les publicités une fois la demande payée et validée par l'administrateur principal.</em>
      ) : (
        published.map((p) => (
          <div key={p.publicId} className={`ads-banner__item ads-banner__item--${p.adType}`}>
            <span className="ads-banner__tag">{p.adType === 'featured' ? 'Mise en avant' : p.adType === 'targeted' ? `Ciblé · ${p.targetSector ?? ''}` : 'Annonce'}</span>
            <h3>{p.title}</h3>
            <p>{p.message}</p>
          </div>
        ))
      )}
    </div>
  );

  const card = (ad: AdItem, mode: 'own' | 'review') => {
    const meta = STATUS_META[ad.status] ?? { label: ad.status, kind: 'neutral' as const };
    return (
      <article key={ad.publicId} className="ads-card">
        <div className="ads-card__head">
          <span className="ads-card__ref">{ad.reference}</span>
          <Badge status={meta.kind} label={meta.label} />
        </div>
        <h3>{ad.title}</h3>
        <p>{ad.message}</p>
        <div className="ads-card__meta">
          <span>{formatFcfa(ad.amountFcfa)} FCFA · {ad.durationDays ?? 7} j · {ad.adType === 'featured' ? 'Mise en avant' : ad.adType === 'targeted' ? `Ciblée · ${ad.targetSector ?? ''}` : 'Bannière'}</span>
          {mode === 'review' && ad.owner ? <span>{ad.owner.name} ({ad.owner.accountType})</span> : null}
          {ad.startsAt ? <span>Publication : {new Date(ad.startsAt).toLocaleDateString('fr-FR')} → {new Date(ad.endsAt ?? '').toLocaleDateString('fr-FR')}</span> : null}
          {ad.impressions > 0 ? <span>{ad.impressions} affichage(s)</span> : null}
          {ad.paymentReference ? <span className="ads-card__simul">DÉMONSTRATION · {ad.paymentReference} · {ad.paymentMethod}</span> : null}
        </div>
        {ad.rejectReason ? <p className="ads-card__reason">Motif du rejet : {ad.rejectReason}</p> : null}
        <div className="ads-card__actions">
          {mode === 'own' && ad.status === 'pending_payment' ? (
            <Button type="button" onClick={() => openPay(ad)}>Payer par Mobile Money</Button>
          ) : null}
          {mode === 'own' && ad.receiptReference ? (
            <Button type="button" variant="secondary" onClick={() => void receiptsApi.downloadPdf(ad.receiptReference!)}>
              Télécharger le reçu
            </Button>
          ) : null}
          {mode === 'review' && ad.status === 'awaiting_review' ? (
            <>
              <Button type="button" disabled={busy} onClick={() => void approve(ad)}>Publier maintenant</Button>
              <Button type="button" variant="danger" disabled={busy} onClick={() => { setRejecting(ad); setRejectReason(''); }}>Rejeter</Button>
            </>
          ) : null}
        </div>
      </article>
    );
  };

  return (
    <>
      <PageHeader
        title="Espace promotion"
        subtitle="Faites-vous voir : déposez une publicité, payez en Mobile Money, obtenez votre reçu, et l'administrateur principal la publie à la vitrine. Les affichages expirent automatiquement."
      >
        <Link className="btn btn--secondary" to="/espace-promotion">Espace Promotion & recherche visuelle</Link>
      </PageHeader>
      {loadErr ? <Alert kind="error">{loadErr}</Alert> : null}
      {info && !paidResult ? <Alert kind="info">{info}</Alert> : null}

      {/* Scénario 2 — le vendeur demande l'accès à la fonctionnalité publicitaire. */}
      {isVendeur ? (
        <section className="card ads-access">
          <h2>Accès à la fonctionnalité publicitaire</h2>
          {access?.request?.status === 'approved' ? (
            <Alert kind="success">Accès accordé — vous pouvez déposer vos annonces ci-dessous.</Alert>
          ) : access?.request?.status === 'pending' ? (
            <Alert kind="info">Votre demande est en cours d’examen par l’administration.</Alert>
          ) : access?.request?.status === 'rejected' ? (
            <Alert kind="warning">
              Dernière demande refusée{access.request.reason ? ` — motif : ${access.request.reason}` : ''}.
              Vous pouvez soumettre une nouvelle demande.
            </Alert>
          ) : (
            <p className="ads-access__intro">
              La publication d’annonces est soumise à l’accord de l’administration. Demandez l’accès :
              votre demande sera examinée puis acceptée ou refusée avec motif.
            </p>
          )}
          {accessErr ? <Alert kind="error">{accessErr}</Alert> : null}
          {accessInfo ? <Alert kind="success">{accessInfo}</Alert> : null}
          {access?.request?.status !== 'approved' && access?.request?.status !== 'pending' ? (
            <Button type="button" disabled={accessBusy} onClick={() => void requestAdAccess()}>
              {accessBusy ? 'Envoi…' : 'Demander l’accès publicitaire'}
            </Button>
          ) : null}
        </section>
      ) : null}

      {/* Administration : file des demandes d'accès publicitaire. */}
      {isReviewer ? (
        <section className="card ads-access">
          <h2>Demandes d’accès publicitaire</h2>
          {accessErr ? <Alert kind="error">{accessErr}</Alert> : null}
          {accessInfo ? <Alert kind="success">{accessInfo}</Alert> : null}
          {accessRequests.length === 0 ? (
            <p className="card-note">Aucune demande pour le moment.</p>
          ) : (
            <div className="ads-access__list">
              {accessRequests.map((r) => (
                <div key={r.publicId} className="ads-access__item">
                  <div>
                    <strong>{r.owner?.name ?? r.publicId}</strong>
                    <span>{r.owner?.email ?? ''}</span>
                    <Badge
                      status={r.status === 'approved' ? 'active' : r.status === 'rejected' ? 'danger' : 'warning'}
                      label={r.status === 'approved' ? 'Accès accordé' : r.status === 'rejected' ? 'Refusé' : 'En attente'}
                    />
                    {r.reason ? <span>Motif : {r.reason}</span> : null}
                  </div>
                  {r.status === 'pending' ? (
                    <div className="ads-access__actions">
                      <Button type="button" disabled={accessBusy} onClick={() => void reviewAdAccess(r, 'approve')}>
                        Accepter
                      </Button>
                      <Button type="button" variant="danger" disabled={accessBusy} onClick={() => void reviewAdAccess(r, 'reject')}>
                        Rejeter
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {isReviewer && stats ? (
        <div className="ads-stats">
          <div className="ads-stats__cell"><strong>{stats.awaitingReview}</strong><span>à valider</span></div>
          <div className="ads-stats__cell"><strong>{stats.published}</strong><span>en ligne</span></div>
          <div className="ads-stats__cell"><strong>{stats.pendingPayment}</strong><span>paiement attendu</span></div>
          <div className="ads-stats__cell"><strong>{stats.expired}</strong><span>expirées</span></div>
          <div className="ads-stats__cell"><strong>{Intl.NumberFormat('fr-FR').format(stats.collectedFcfa)}</strong><span>F encaissés (démo)</span></div>
          <div className="ads-stats__cell"><strong>{stats.impressions}</strong><span>affichages</span></div>
        </div>
      ) : null}

      {banner}

      {canManage && !isReviewer && (!isVendeur || access?.canSubmit) ? (
        <form className="card ads-form" onSubmit={submit}>
          <h2>Déposer une publicité</h2>
          <label className="field">
            <span>Titre *</span>
            <input value={form.title} maxLength={160} required
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Ex. : Matériels de construction à prix direct" />
          </label>
          <label className="field">
            <span>Message publicitaire *</span>
            <textarea value={form.message} rows={3} maxLength={1000} required
              onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
              placeholder="Contenu affiché aux visiteurs : offre, tarif, contact…" />
          </label>
          <div className="ads-form__row">
            <label className="field">
              <span>Type de diffusion</span>
              <select value={adType} onChange={(e) => setAdType(e.target.value as AdType)}>
                <option value="banner">Bannière simple</option>
                <option value="featured">Mise en avant</option>
                <option value="targeted">Ciblée par secteur</option>
              </select>
            </label>
            {adType === 'targeted' ? (
              <label className="field">
                <span>Secteur visé *</span>
                <select value={form.sector} required
                  onChange={(e) => setForm((f) => ({ ...f, sector: e.target.value }))}>
                  <option value="">— Choisir un secteur —</option>
                  {sectors.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
                </select>
              </label>
            ) : null}
          </div>
          <fieldset className="ads-durations">
            <legend>Durée d'affichage</legend>
            {pricing.map((d) => (
              <label key={d.days} className={`ads-duration ${days === d.days ? 'is-selected' : ''}`}>
                <input type="radio" name="ad-duration" checked={days === d.days} onChange={() => setDays(d.days)} />
                <strong>{d.label}</strong>
                <span>{Intl.NumberFormat('fr-FR').format(d.amountFcfa)} FCFA</span>
              </label>
            ))}
          </fieldset>
          <p className="ads-total">Montant à payer : <strong>{Intl.NumberFormat('fr-FR').format(price)} FCFA</strong></p>
          {formErr ? <Alert kind="error">{formErr}</Alert> : null}
          <Button type="submit" disabled={busy}>{busy ? 'Dépôt…' : 'Déposer la demande'}</Button>
        </form>
      ) : null}

      {loading ? (
        <Spinner label="Chargement des publicités…" />
      ) : (
        <>
          {canManage ? (
            <section>
              <h2 className="ads-section-title">Mes publicités</h2>
              {mine.length === 0 ? <Empty>Aucune demande -- déposez la première publicité ci-dessus.</Empty>
                : <div className="ads-grid">{mine.map((a) => card(a, 'own'))}</div>}
            </section>
          ) : null}

          {isReviewer ? (
            <section>
              <h2 className="ads-section-title">Demandes de publicité -- toutes</h2>
              {all.length === 0 ? <Empty>Aucune demande inexistante pour le moment.</Empty>
                : <div className="ads-grid">{all.map((a) => card(a, 'review'))}</div>}
            </section>
          ) : null}
        </>
      )}

      {/* Modale de paiement Mobile Money — SIMULATION clairement identifiée */}
      <Modal open={!!paying} title="Paiement Mobile Money (DÉMONSTRATION)" onClose={() => { setPaying(null); setPaidResult(null); }}>
        {paying ? (
          <form className="ads-pay" onSubmit={doPay}>
            <div className="ads-pay__summary">
              <div><span>Demande</span><strong>{paying.reference} — {paying.title}</strong></div>
              <div><span>Montant</span><strong>{Intl.NumberFormat('fr-FR').format(paying.amountFcfa)} FCFA</strong></div>
            </div>
            {paidResult ? (
              <>
                <Alert kind="success">
                  SIMULATION enregistrée : référence {paidResult.reference} — <strong>aucun montant réel n'a été débité</strong>.
                  Reçu PAY {paidResult.receipt} disponible dans « Mes reçus ».
                </Alert>
                <Button type="button" variant="secondary"
                  onClick={() => void receiptsApi.downloadPdf(paidResult.receipt)}>
                  Télécharger le reçu PAY
                </Button>
              </>
            ) : (
              <>
                <p className="ads-pay__notice">
                  Il s'agit d'une <strong>simulation de démonstration</strong> : aucun appel réel à MTN ou Airtel n'est effectué.
                </p>
                <div className="ads-pay__mobiles">
                  <label className={`ads-mobile ${payMethod === 'MTN' ? 'is-selected' : ''}`}>
                    <input type="radio" name="ads-mm" checked={payMethod === 'MTN'} onChange={() => setPayMethod('MTN')} />
                    <strong>MTN Mobile Money</strong>
                  </label>
                  <label className={`ads-mobile ${payMethod === 'AIRTEL' ? 'is-selected' : ''}`}>
                    <input type="radio" name="ads-mm" checked={payMethod === 'AIRTEL'} onChange={() => setPayMethod('AIRTEL')} />
                    <strong>Airtel Money</strong>
                  </label>
                </div>
                <label className="field">
                  <span>Numéro du compte {payMethod === 'MTN' ? 'MTN' : 'Airtel'} *</span>
                  <input value={payPhone} inputMode="tel" required
                    onChange={(e) => setPayPhone(e.target.value.replace(/[^0-9\\s+]/g, ''))}
                    placeholder="Ex. : 06 980 64 68" />
                </label>
                {payErr ? <Alert kind="error">{payErr}</Alert> : null}
                <Button type="submit" disabled={busy}>
                  {busy ? 'Traitement simulé…' : 'Valider le paiement (simulation)'}
                </Button>
              </>
            )}
          </form>
        ) : null}
      </Modal>

      {/* Modale de rejet (administrateur principal) */}
      <Modal open={!!rejecting} title="Rejeter la demande de publicité" onClose={() => setRejecting(null)}>
        {rejecting ? (
          <form className="ads-pay" onSubmit={doReject}>
            <p>Demande {rejecting.reference} : « {rejecting.title} »</p>
            <label className="field">
              <span>Motif (obligatoire) *</span>
              <textarea value={rejectReason} rows={3} required maxLength={500}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Ex. : contenu non conforme à la charte" />
            </label>
            <Button type="submit" variant="danger" disabled={busy}>Envoyer le rejet</Button>
          </form>
        ) : null}
      </Modal>
    </>
  );
}
