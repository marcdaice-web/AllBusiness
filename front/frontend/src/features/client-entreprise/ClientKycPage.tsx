// Mon identification (KYC) — informations, pièces justificatives dynamiques,
// récapitulatif, suivi et reprise après rejet.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, FileUp, Plus, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { kycApi, usersApi, type MyKycCase } from '../../api/endpoints';
import {
  CAlert,
  CModal,
  CPageHead,
  CPanel,
  CSpinner,
  StatusBadge,
  errorMessage,
  formatDate,
  labelFor,
} from './client-ui';

type DocSlot = { key: string; label: string; hint: string; required: boolean };
type DocTypeDef = { value: string; label: string; slots: DocSlot[] };

const DOCUMENT_TYPES: DocTypeDef[] = [
  {
    value: "Carte nationale d'identité",
    label: "Carte nationale d'identité",
    slots: [
      { key: 'identity_front', label: "Pièce d'identité — recto", hint: 'Face avant de la carte, lisible et non rognée.', required: true },
      { key: 'identity_back', label: "Pièce d'identité — verso", hint: 'Face arrière de la carte, lisible et non rognée.', required: true },
    ],
  },
  {
    value: 'NIU',
    label: 'NIU',
    slots: [
      { key: 'niu_front', label: 'NIU — recto', hint: 'Face avant du document NIU.', required: true },
      { key: 'niu_back', label: 'NIU — verso', hint: 'Face arrière du document NIU.', required: true },
    ],
  },
  {
    value: 'Passeport',
    label: 'Passeport',
    slots: [
      { key: 'passport_page', label: "Page principale du passeport", hint: 'Page avec photo, nom, numéro et dates.', required: true },
      { key: 'passport_visa', label: 'Page des visas / cachets', hint: 'Facultatif : pages utiles à la vérification.', required: false },
    ],
  },
];

const ALL_SLOTS = DOCUMENT_TYPES.flatMap((t) => t.slots);

interface IdentityForm {
  documentType: string;
  documentNumber: string;
  issuedAt: string;
  expiresAt: string;
}

const EMPTY_ID: IdentityForm = {
  documentType: DOCUMENT_TYPES[0].value,
  documentNumber: '',
  issuedAt: '',
  expiresAt: '',
};

function findType(value: string | undefined): DocTypeDef {
  if (!value) return DOCUMENT_TYPES[0];
  const lower = value.toLowerCase();
  if (lower.includes('passeport')) return DOCUMENT_TYPES[2];
  if (lower.includes('niu')) return DOCUMENT_TYPES[1];
  return DOCUMENT_TYPES[0];
}

/** Saisie du numero de piece : chiffres uniquement, 14 maximum, espaces de presentation. */
function formatDocumentNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 14);
  return digits.replace(/(\d{2})(?=\d)/g, '$1 ').trim();
}

/**
 * Regles de validite de la piece, identiques au serveur :
 * carte nationale d'identite et NIU -> 10 ans, passeport -> 5 ans.
 */
function identityIssue(identity: IdentityForm): string | null {
  const digits = identity.documentNumber.replace(/\s+/g, '');
  if (digits.length === 0) return null;
  if (!/^\d+$/.test(digits)) return 'Le numero de la piece doit contenir uniquement des chiffres.';
  if (digits.length > 14) return 'Le numero de la piece est limite a 14 chiffres.';
  const type = findType(identity.documentType);
  const years = type.value === 'Passeport' ? 5 : 10;
  if (identity.issuedAt && identity.expiresAt) {
    const issued = new Date(identity.issuedAt);
    const expires = new Date(identity.expiresAt);
    if (Number.isNaN(issued.getTime()) || Number.isNaN(expires.getTime())) {
      return 'Dates invalides : verifiez la date d emission et la date d expiration.';
    }
    const expected = new Date(issued);
    expected.setFullYear(expected.getFullYear() + years);
    const tolerance = 3 * 24 * 60 * 60 * 1000;
    if (Math.abs(expires.getTime() - expected.getTime()) > tolerance) {
      return 'Pour ' + type.label + ', l ecart entre la date d emission et la date d expiration doit etre de ' + years + ' ans.';
    }
  }
  return null;
}

export function ClientKycPage() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [caseData, setCaseData] = useState<MyKycCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  useAutoDismiss(info, setInfo, 3000);
  const [identity, setIdentity] = useState<IdentityForm>(EMPTY_ID);
  const [personal, setPersonal] = useState({ firstName: '', lastName: '', phone: '' });
  // Les messages d'aide liés au rejet disparaissent après 3 secondes.
  const [showRejectionHelp, setShowRejectionHelp] = useState(false);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [step, setStep] = useState<1 | 2>(1);
  const [submitting, setSubmitting] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [confirmResume, setConfirmResume] = useState(false);
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const previewRef = useRef<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setPersonal({ firstName: user?.firstName ?? '', lastName: user?.lastName ?? '', phone: user?.phone ?? '' });
    try {
      const list = await kycApi.me();
      const latest = (Array.isArray(list) ? list : [])[0] ?? null;
      setCaseData(latest);
      if (latest?.identity) {
        setIdentity({
          documentType: findType(latest.identity.documentType).value,
          documentNumber: latest.identity.documentNumber || '',
          issuedAt: latest.identity.issuedAt || '',
          expiresAt: latest.identity.expiresAt || '',
        });
      }
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Votre dossier KYC est momentanément indisponible.'));
    } finally {
      setLoading(false);
    }
  }, [user?.firstName, user?.lastName, user?.phone]);

  useEffect(() => { void load(); }, [load]);

  // Les indications de rejet/reprise sont des aides temporaires (3 s).
  useEffect(() => {
    if (!caseData || caseData.status !== 'rejected') {
      setShowRejectionHelp(false);
      return;
    }
    setShowRejectionHelp(true);
    const timer = window.setTimeout(() => setShowRejectionHelp(false), 3000);
    return () => window.clearTimeout(timer);
  }, [caseData?.publicId, caseData?.status]);

  useEffect(() => () => {
    Object.values(previewRef.current).forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const status = caseData?.status ?? 'draft';
  const sending = status === 'pending' || status === 'in_review';
  const attemptCount = Number(caseData?.resubmissionCount ?? 0);
  const attemptsExhausted = status === 'rejected' && attemptCount >= 2;
  const canEdit = !caseData || status === 'awaiting_documents' || (status === 'rejected' && !attemptsExhausted);
  const selectedType = useMemo(() => findType(identity.documentType), [identity.documentType]);
  const requiredSlots = selectedType.slots.filter((slot) => slot.required);

  const setDocumentType = (value: string) => {
    const nextType = findType(value);
    const allowed = new Set(nextType.slots.map((slot) => slot.key));
    // Les justificatifs importés qui ne correspondent plus au type choisi sont retirés.
    setFiles((prev) => Object.fromEntries(Object.entries(prev).filter(([key, file]) => allowed.has(key) && file)));
    setPreviews((prev) => {
      const next: Record<string, string> = {};
      for (const [key, url] of Object.entries(prev)) {
        if (allowed.has(key)) next[key] = url;
        else URL.revokeObjectURL(url);
      }
      previewRef.current = next;
      return next;
    });
    setIdentity((prev) => ({ ...prev, documentType: nextType.value }));
  };

  const attachFile = (slot: DocSlot, file: File | undefined) => {
    if (!file) return;
    setFiles((prev) => ({ ...prev, [slot.key]: file }));
    setPreviews((prev) => {
      if (prev[slot.key]) URL.revokeObjectURL(prev[slot.key]);
      const url = file.type.startsWith('image/') ? URL.createObjectURL(file) : '';
      const next = { ...prev, [slot.key]: url };
      previewRef.current = next;
      return next;
    });
    setError('');
  };

  const removeFile = (slot: DocSlot) => {
    setFiles((prev) => ({ ...prev, [slot.key]: null }));
    setPreviews((prev) => {
      if (prev[slot.key]) URL.revokeObjectURL(prev[slot.key]);
      const next = { ...prev, [slot.key]: '' };
      previewRef.current = next;
      return next;
    });
  };

  const openPreview = (slot: DocSlot) => {
    const file = files[slot.key];
    if (!file) return;
    const url = previews[slot.key] || URL.createObjectURL(file);
    setPreview({ url, name: `${slot.label} — ${file.name}` });
  };

  const missingSlots = requiredSlots.filter((slot) => !files[slot.key]);
  const identityError = identityIssue(identity);
  const formReady = !identityError && identity.documentNumber.replace(/\s+/g, '').length >= 4
    && personal.firstName.trim().length >= 2
    && personal.lastName.trim().length >= 2
    && missingSlots.length === 0;

  // Reprise d'un dossier rejeté : confirmation explicite, réinitialisation du
  // formulaire actif, notification de l'agent. L'ancienne version reste archivée.
  const resumeRequest = async () => {
    if (!caseData) return;
    if (attemptsExhausted) {
      setError('Vous avez épuisé vos deux nouvelles soumissions après le rejet initial. Contactez le support pour toute situation particulière.');
      return;
    }
    setConfirmResume(true);
  };

  const performResume = async () => {
    if (!caseData) return;
    setConfirmResume(false);
    setResuming(true);
    setError('');
    setInfo('');
    try {
      await kycApi.resume(caseData.publicId);
      Object.values(previewRef.current).forEach((url) => URL.revokeObjectURL(url));
      previewRef.current = {};
      setFiles({});
      setPreviews({});
      // Les informations personnelles et la pièce renseignée sont conservées :
      // seuls les documents précédemment transmis sont retirés du formulaire.
      setStep(1);
      setInfo('Votre demande a été reprise. Renseignez à nouveau vos informations et importez de nouveaux justificatifs.');
      window.setTimeout(() => {
        document.getElementById('kyc-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'La reprise de la demande a échoué.'));
    } finally {
      setResuming(false);
    }
  };

  const uploadAndSubmit = async () => {
    setSubmitting(true);
    setError('');
    setInfo('');
    try {
      if (personal.firstName.trim().length >= 2 && personal.lastName.trim().length >= 2) {
        await usersApi.updateMe({
          firstName: personal.firstName.trim(),
          lastName: personal.lastName.trim(),
          ...(personal.phone.trim() ? { phone: personal.phone.trim() } : {}),
        });
        await refresh();
      }
      if (missingSlots.length > 0) {
        setError(`Joignez les justificatifs obligatoires : ${missingSlots.map((slot) => slot.label).join(', ')}.`);
        setSubmitting(false);
        setStep(1);
        return;
      }
      const documents: { documentType: string; filePublicId: string }[] = [];
      for (const [documentType, file] of Object.entries(files)) {
        if (!file) continue;
        const uploaded = await kycApi.uploadDocument(file, 'kyc');
        documents.push({ documentType, filePublicId: uploaded.filePublicId });
      }
      await kycApi.submit({
        identity: {
          documentType: identity.documentType,
          documentNumber: identity.documentNumber.trim(),
          ...(identity.issuedAt ? { issuedAt: identity.issuedAt } : {}),
          ...(identity.expiresAt ? { expiresAt: identity.expiresAt } : {}),
        },
        documents,
      });
      setInfo(status === 'awaiting_documents'
        ? 'Dossier renvoyé. L’agent du centre d’appel a été notifié pour vérification.'
        : 'Dossier transmis. Il sera examiné par l’équipe de vérification ALL BUSINESS.');
      Object.values(previewRef.current).forEach((url) => URL.revokeObjectURL(url));
      previewRef.current = {};
      setFiles({});
      setPreviews({});
      setStep(1);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'La soumission du dossier a échoué.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <CSpinner label="Chargement de votre dossier KYC…" />;

  const statusTone = status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : status === 'draft' ? 'neutral' : 'warning';
  const submitLabel = status === 'awaiting_documents' ? 'Renvoyer le dossier' : 'Envoyer le dossier';

  return (
    <>
      <CPageHead
        title="Identification KYC"
        subtitle="Soumettez les pièces d’identité nécessaires à la vérification de l’entreprise. Vos documents restent privés et ne sont jamais publics."
        actions={
          <>
            {status === 'rejected' && !attemptsExhausted ? (
              <button type="button" className="cp-btn cp-btn--white" disabled={resuming} onClick={() => void resumeRequest()}>
                <RotateCcw size={15} /> {resuming ? 'Reprise…' : 'Reprendre la demande'}
              </button>
            ) : null}
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-entreprise/tableau-de-bord')}><ArrowLeft size={15} /> Tableau de bord</button>
          </>
        }
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {info ? <CAlert kind={info.includes('impossible') ? 'error' : 'success'}>{info}</CAlert> : null}

      {step === 2 ? (
        <CPanel title="Récapitulatif avant soumission" subtitle="Vérifiez les informations et chaque image avant l'envoi.">
          <div className="cp-kv"><span>Titulaire</span><strong>{[personal.firstName, personal.lastName].filter(Boolean).join(' ') || '—'}</strong></div>
          <div className="cp-kv"><span>Type de pièce</span><strong>{selectedType.label}</strong></div>
          <div className="cp-kv"><span>Numéro</span><strong>{identity.documentNumber || '—'}</strong></div>
          <div className="cp-kv"><span>Émise le</span><strong>{identity.issuedAt ? formatDate(identity.issuedAt) : 'Non précisé'}</strong></div>
          <div className="cp-kv"><span>Expire le</span><strong>{identity.expiresAt ? formatDate(identity.expiresAt) : 'Non précisé'}</strong></div>
          <div style={{ margin: '14px 0' }}>
            <strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>Pièces justificatives</strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
              {selectedType.slots.filter((slot) => files[slot.key]).map((slot) => (
                <div key={slot.key} style={{ border: '1px solid var(--cp-line)', borderRadius: 10, padding: 10 }}>
                  {previews[slot.key]
                    ? <img src={previews[slot.key]} alt={slot.label} style={{ width: '100%', height: 96, objectFit: 'cover', borderRadius: 7 }} />
                    : <div className="cp-hint" style={{ height: 96, display: 'grid', placeItems: 'center', background: 'var(--cp-surface-2)', borderRadius: 7 }}>Document PDF</div>}
                  <div style={{ fontSize: 12.2, fontWeight: 650, marginTop: 8 }}>{slot.label}</div>
                  <div className="cp-hint" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{files[slot.key]?.name}</div>
                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" style={{ marginTop: 6 }} onClick={() => openPreview(slot)}><Eye size={13} /> Vérifier l'image</button>
                </div>
              ))}
            </div>
          </div>
          <CAlert kind="info">En confirmant, vous certifiez l'exactitude des informations et l'authenticité des pièces transmises.</CAlert>
          <div className="cp-row" style={{ marginTop: 16 }}>
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setStep(1)}><ArrowLeft size={15} /> Modifier</button>
            <button type="button" className="cp-btn cp-btn--primary" disabled={submitting} onClick={() => void uploadAndSubmit()}>
              <FileUp size={15} /> {submitting ? 'Transmission…' : submitLabel}
            </button>
          </div>
        </CPanel>
      ) : (
        <>
          <div className="cp-detail-grid">
            <div className="cp-stack">
              {sending ? (
                <CPanel title="Dossier en cours de vérification" subtitle="Vous serez notifié dès qu'une décision sera rendue.">
                  <div className="cp-row" style={{ marginBottom: 10 }}>
                    <StatusBadge status={status} label={labelFor('kyc', status)} />
                    <span className="cp-hint">Version {caseData?.version ?? 1} · déposé le {formatDate(caseData?.updatedAt)}</span>
                  </div>
                  <CAlert kind="info">Le dossier est en cours d'examen. Aucune nouvelle soumission n'est possible tant que la vérification n'est pas terminée.</CAlert>
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate('/espace-entreprise/messages')}>Contacter l'équipe</button>
                </CPanel>
              ) : status === 'approved' ? (
                <CPanel title="Identité vérifiée" subtitle="Votre dossier KYC est validé.">
                  <div className="cp-row" style={{ marginBottom: 10 }}><CheckCircle2 size={18} style={{ color: 'var(--cp-ok)' }} /><strong style={{ fontSize: 14 }}>Dossier validé</strong></div>
                  <CAlert kind="success">Votre identité a été vérifiée. Vous pouvez désormais recevoir des missions et régler vos prestations.</CAlert>
                </CPanel>
              ) : attemptsExhausted ? (
                <CPanel title="Nouvelles soumissions épuisées" subtitle="Deux reprises ont déjà été effectuées après le rejet initial.">
                  <CAlert kind="error">
                    Vous avez épuisé vos deux nouvelles soumissions KYC possibles après le rejet initial. Aucune nouvelle reprise n'est autorisée. Contactez le support ALL BUSINESS pour toute situation particulière.
                  </CAlert>
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate('/espace-entreprise/messages')}>Contacter le support</button>
                </CPanel>
              ) : (
                <div id="kyc-form">
                <CPanel
                  title={status === 'awaiting_documents' ? 'Compléter mon dossier' : 'Soumettre mon identification'}
                  subtitle={status === 'awaiting_documents'
                    ? 'Corrigez ou complétez les éléments demandés puis renvoyez le dossier.'
                    : 'Renseignez votre pièce d’identité et joignez les justificatifs correspondants.'}
                >
                  {showRejectionHelp && caseData?.decisionReason ? (
                    <CAlert kind="warning">
                      {status === 'awaiting_documents' ? 'Complément demandé par l’agent : ' : 'Motif du rejet : '}
                      {caseData.decisionReason}
                    </CAlert>
                  ) : null}
                  {showRejectionHelp && status === 'rejected' ? (
                    <CAlert kind="info">
                      Nouvelle soumission {attemptCount + 1} sur 2 après le rejet initial. Cliquez sur « Reprendre la demande » pour réinitialiser le formulaire avant de le compléter.
                    </CAlert>
                  ) : null}
                  <form onSubmit={(e) => { e.preventDefault(); if (formReady) setStep(2); }}>
                    <div className="cp-form-section">
                      <h3>Informations personnelles</h3>
                      <div className="cp-form-grid">
                        <label className="cp-field"><span>Prénom *</span><input className="cp-input" value={personal.firstName} onChange={(e) => setPersonal({ ...personal, firstName: e.target.value })} required /></label>
                        <label className="cp-field"><span>Nom *</span><input className="cp-input" value={personal.lastName} onChange={(e) => setPersonal({ ...personal, lastName: e.target.value })} required /></label>
                        <label className="cp-field"><span>Adresse e-mail</span><input className="cp-input" value={user?.email ?? ''} readOnly /></label>
                        <label className="cp-field"><span>Téléphone</span><input className="cp-input" value={personal.phone} onChange={(e) => setPersonal({ ...personal, phone: e.target.value })} placeholder="+242 06 000 00 00" /></label>
                      </div>
                    </div>

                    <div className="cp-form-section">
                      <h3>Pièce d'identité</h3>
                      <div className="cp-form-grid">
                        <label className="cp-field">
                          <span>Type de document *</span>
                          <select className="cp-select" value={identity.documentType} onChange={(e) => setDocumentType(e.target.value)}>
                            {DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                          </select>
                        </label>
                        <label className="cp-field">
                          <span>Numéro de la pièce *</span>
                          <input
                            className="cp-input"
                            inputMode="numeric"
                            placeholder="15 17 23 42 70 582"
                            value={identity.documentNumber}
                            onChange={(e) => setIdentity({ ...identity, documentNumber: formatDocumentNumber(e.target.value) })}
                            required
                          />
                          <small className="cp-hint">Chiffres uniquement — 14 chiffres maximum.</small>
                        </label>
                        <label className="cp-field"><span>Date d'émission</span><input type="date" className="cp-input" value={identity.issuedAt} onChange={(e) => setIdentity({ ...identity, issuedAt: e.target.value })} /></label>
                        <label className="cp-field"><span>Date d'expiration</span><input type="date" className="cp-input" value={identity.expiresAt} onChange={(e) => setIdentity({ ...identity, expiresAt: e.target.value })} /></label>
                      </div>
                      <small className="cp-hint">
                        Carte nationale d'identité et NIU : 10 ans entre l'émission et l'expiration. Passeport : 5 ans.
                      </small>
                      {identityError ? <CAlert kind="error">{identityError}</CAlert> : null}
                    </div>

                    <div className="cp-form-section">
                      <h3>Pièces justificatives — {selectedType.label}</h3>
                      <p className="cp-hint" style={{ marginBottom: 12 }}>
                        Les emplacements s’adaptent au type de document sélectionné. Formats acceptés : PNG, JPEG, WebP ou PDF — 8 Mo maximum par fichier.
                      </p>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                        {selectedType.slots.map((slot) => {
                          const file = files[slot.key];
                          return (
                            <div key={slot.key} style={{ border: '1px solid var(--cp-line)', borderRadius: 10, padding: 12 }}>
                              <strong style={{ display: 'block', fontSize: 12.8 }}>{slot.label}{slot.required ? ' *' : ''}</strong>
                              <small className="cp-hint" style={{ display: 'block', marginBottom: 8 }}>{slot.hint}</small>
                              {file ? (
                                <>
                                  {previews[slot.key]
                                    ? <img src={previews[slot.key]} alt={slot.label} style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: 8 }} />
                                    : <div className="cp-hint" style={{ height: 110, display: 'grid', placeItems: 'center', background: 'var(--cp-surface-2)', borderRadius: 8 }}>Document PDF</div>}
                                  <div className="cp-hint" style={{ margin: '7px 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file.name}</div>
                                  <div className="cp-row" style={{ gap: 6 }}>
                                    <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => openPreview(slot)}><Eye size={13} /> Vérifier</button>
                                    <label className="cp-btn cp-btn--ghost cp-btn--sm" style={{ cursor: 'pointer' }}>
                                      <Plus size={13} /> Remplacer
                                      <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" style={{ display: 'none' }} onChange={(e) => attachFile(slot, e.target.files?.[0])} />
                                    </label>
                                    <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => removeFile(slot)}><Trash2 size={13} /> Retirer</button>
                                  </div>
                                </>
                              ) : (
                                <label className="cp-btn cp-btn--secondary cp-btn--sm" style={{ cursor: 'pointer' }}>
                                  <Plus size={14} /> Ajouter un justificatif
                                  <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" style={{ display: 'none' }} onChange={(e) => attachFile(slot, e.target.files?.[0])} />
                                </label>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="cp-form-foot">
                      <span className="cp-hint">Un récapitulatif vous sera présenté avant l'envoi.</span>
                      <button type="submit" className="cp-btn cp-btn--primary" disabled={!formReady}>
                        Vérifier le dossier <FileUp size={15} />
                      </button>
                    </div>
                  </form>
                </CPanel>
                </div>
              )}
            </div>

            <div className="cp-stack">
              <CPanel title="Statut du dossier" subtitle="Suivi de la vérification.">
                <div className="cp-row" style={{ marginBottom: 12 }}>
                  <span className="cp-quick__icon" style={{ width: 42, height: 42 }}><ShieldCheck size={19} /></span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.6 }}>{caseData ? labelFor('kyc', status) : 'Non soumis'}</div>
                    <div className="cp-hint">{caseData ? `Mis à jour le ${formatDate(caseData.updatedAt)}` : 'Aucun dossier pour le moment'}</div>
                  </div>
                </div>
                <span className={`cp-badge cp-badge--${statusTone}`}>{caseData ? labelFor('kyc', status) : 'À soumettre'}</span>
                <ul className="cp-timeline" style={{ marginTop: 16 }}>
                  <li><strong>Compte créé</strong><small>Informations de base enregistrées</small></li>
                  <li><strong>Dossier soumis</strong><small>{caseData ? `Version ${caseData.version} · ${formatDate(caseData.updatedAt)}` : 'En attente de vos pièces'}</small></li>
                  <li><strong>Vérification</strong><small>{caseData ? labelFor('kyc', status) : 'À venir'}</small></li>
                  <li><strong>Décision</strong><small>{status === 'approved' ? 'Identité validée' : status === 'rejected' ? 'Dossier refusé' : 'En attente'}</small></li>
                </ul>
              </CPanel>
            </div>
          </div>
        </>
      )}

      <CModal
        open={confirmResume}
        title="Reprendre la demande KYC"
        onClose={() => setConfirmResume(false)}
      >
        <p className="cp-hint" style={{ marginBottom: 14 }}>
          Voulez-vous réellement reprendre votre demande KYC ? Les anciens documents seront retirés
          du formulaire ; vos informations personnelles seront conservées et resteront modifiables.
        </p>
        <div className="cp-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setConfirmResume(false)}>
            Annuler
          </button>
          <button type="button" className="cp-btn cp-btn--primary" onClick={() => void performResume()}>
            Oui
          </button>
        </div>
      </CModal>

      {preview ? (
        <CModal open title="Vérification du justificatif" onClose={() => setPreview(null)}>
          <p className="cp-hint" style={{ marginBottom: 10 }}>{preview.name}</p>
          {preview.url
            ? <img src={preview.url} alt="Justificatif" style={{ width: '100%', borderRadius: 10 }} />
            : <p className="cp-hint">Ce fichier est un PDF. Ouvrez-le pour le vérifier.</p>}
          <div className="cp-row" style={{ marginTop: 12 }}>
            {preview.url ? <a className="cp-btn cp-btn--secondary cp-btn--sm" href={preview.url} target="_blank" rel="noreferrer">Ouvrir dans un onglet</a> : null}
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setPreview(null)}>Fermer</button>
          </div>
        </CModal>
      ) : null}
    </>
  );
}
