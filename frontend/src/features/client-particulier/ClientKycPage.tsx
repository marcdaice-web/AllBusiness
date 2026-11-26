// Mon identification (KYC) — informations, pièces justificatives, récapitulatif et suivi.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Download, FileUp, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { kycApi, usersApi, type MyKycCase } from '../../api/endpoints';
import {
  CAlert,
  CEmpty,
  CPageHead,
  CPanel,
  CSpinner,
  StatusBadge,
  errorMessage,
  formatDate,
  labelFor,
} from './client-ui';

const DOC_TYPES = [
  { value: 'identity_front', label: "Pièce d'identité — recto" },
  { value: 'identity_back', label: "Pièce d'identité — verso" },
  { value: 'selfie', label: 'Photo du titulaire (selfie)' },
  { value: 'proof_address', label: 'Justificatif de domicile' },
];

const ID_TYPES = ["Carte nationale d'identité", 'Passeport', 'Permis de conduire', "Carte de séjour"];

interface IdentityForm {
  documentType: string;
  documentNumber: string;
  issuedAt: string;
  expiresAt: string;
  country: string;
  city: string;
  address: string;
}

const EMPTY_ID: IdentityForm = {
  documentType: ID_TYPES[0], documentNumber: '', issuedAt: '', expiresAt: '',
  country: 'Congo', city: '', address: '',
};

export function ClientKycPage() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [caseData, setCaseData] = useState<MyKycCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [identity, setIdentity] = useState<IdentityForm>(EMPTY_ID);
  const [personal, setPersonal] = useState({ firstName: '', lastName: '', phone: '' });
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [step, setStep] = useState<1 | 2>(1);
  const [submitting, setSubmitting] = useState(false);
  const [downloading, setDownloading] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setPersonal({ firstName: user?.firstName ?? '', lastName: user?.lastName ?? '', phone: user?.phone ?? '' });
    try {
      const list = await kycApi.me();
      const latest = (Array.isArray(list) ? list : [])[0] ?? null;
      setCaseData(latest);
      if (latest?.identity) {
        setIdentity({
          documentType: latest.identity.documentType || ID_TYPES[0],
          documentNumber: latest.identity.documentNumber || '',
          issuedAt: latest.identity.issuedAt || '',
          expiresAt: latest.identity.expiresAt || '',
          country: latest.identity.country || 'Congo',
          city: latest.identity.city || user?.city || '',
          address: latest.identity.address || user?.address || '',
        });
      } else {
        setIdentity((f) => ({ ...f, city: f.city || user?.city || '', address: f.address || user?.address || '' }));
      }
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Votre dossier KYC est momentanément indisponible.'));
    } finally {
      setLoading(false);
    }
  }, [user?.firstName, user?.lastName, user?.phone, user?.city, user?.address]);

  useEffect(() => { void load(); }, [load]);

  const canSubmit = !caseData || ['awaiting_documents', 'rejected'].includes(caseData.status);
  const sending = caseData?.status === 'pending' || caseData?.status === 'in_review';

  const resetForm = () => {
    setFiles({});
    setStep(1);
    setError('');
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
      const documents: { documentType: string; filePublicId: string }[] = [];
      for (const [documentType, file] of Object.entries(files)) {
        if (!file) continue;
        const uploaded = await kycApi.uploadDocument(file, 'kyc');
        documents.push({ documentType, filePublicId: uploaded.filePublicId });
      }
      if (documents.length === 0) {
        setError('Joignez au moins votre pièce d’identité pour soumettre le dossier.');
        setSubmitting(false);
        return;
      }
      await kycApi.submit({
        identity: {
          documentType: identity.documentType,
          documentNumber: identity.documentNumber.trim(),
          ...(identity.issuedAt ? { issuedAt: identity.issuedAt } : {}),
          ...(identity.expiresAt ? { expiresAt: identity.expiresAt } : {}),
          country: identity.country,
          city: identity.city.trim(),
          address: identity.address.trim(),
        },
        documents,
      });
      setInfo('Dossier transmis. Il sera examiné par l’équipe de vérification ALL BUSINESS.');
      setFiles({});
      setStep(1);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'La soumission du dossier a échoué.'));
    } finally {
      setSubmitting(false);
    }
  };

  const downloadDoc = async (filePublicId: string, name: string) => {
    setDownloading(filePublicId);
    setInfo('');
    try {
      await kycApi.downloadFile(filePublicId, name);
    } catch (err) {
      setInfo(errorMessage(err, 'Téléchargement impossible.'));
    } finally {
      setDownloading('');
    }
  };

  if (loading) return <CSpinner label="Chargement de votre dossier KYC…" />;

  const status = caseData?.status ?? 'draft';
  const statusTone = status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : status === 'draft' ? 'neutral' : 'warning';

  return (
    <>
      <CPageHead
        eyebrow="Vérification d'identité"
        title="Mon identification (KYC)"
        subtitle="Sécurisez vos dossiers en soumettant une pièce d'identité valide. Vos documents restent privés et ne sont jamais publics."
        actions={<button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-client/tableau-de-bord')}><ArrowLeft size={15} /> Tableau de bord</button>}
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {info ? <CAlert kind={info.includes('impossible') ? 'error' : 'success'}>{info}</CAlert> : null}

      {step === 2 ? (
        <CPanel title="Récapitulatif avant soumission" subtitle="Vérifiez les informations : elles seront transmises à l'agent KYC.">
          <div className="cp-kv"><span>Titulaire</span><strong>{[user?.firstName, user?.lastName].filter(Boolean).join(' ') || '—'}</strong></div>
          <div className="cp-kv"><span>Type de pièce</span><strong>{identity.documentType}</strong></div>
          <div className="cp-kv"><span>Numéro</span><strong>{identity.documentNumber || '—'}</strong></div>
          <div className="cp-kv"><span>Délivrée le</span><strong>{identity.issuedAt ? formatDate(identity.issuedAt) : 'Non précisé'}</strong></div>
          <div className="cp-kv"><span>Expire le</span><strong>{identity.expiresAt ? formatDate(identity.expiresAt) : 'Non précisé'}</strong></div>
          <div className="cp-kv"><span>Pays / ville</span><strong>{[identity.country, identity.city].filter(Boolean).join(' · ') || '—'}</strong></div>
          <div className="cp-kv"><span>Adresse</span><strong>{identity.address || '—'}</strong></div>
          <div className="cp-kv"><span>Pièces jointe</span><strong>{Object.values(files).filter(Boolean).length} fichier(s)</strong></div>
          <div className="cp-row" style={{ marginTop: 16 }}>
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setStep(1)}><ArrowLeft size={15} /> Modifier</button>
            <button type="button" className="cp-btn cp-btn--primary" disabled={submitting} onClick={() => void uploadAndSubmit()}>
              {submitting ? 'Transmission…' : 'Soumettre mon dossier'}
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
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate('/espace-client/messages')}>Contacter l'équipe</button>
                </CPanel>
              ) : status === 'approved' ? (
                <CPanel title="Identité vérifiée" subtitle="Votre dossier KYC est validé.">
                  <div className="cp-row" style={{ marginBottom: 10 }}><CheckCircle2 size={18} style={{ color: 'var(--cp-ok)' }} /><strong style={{ fontSize: 14 }}>Dossier validé</strong></div>
                  <CAlert kind="success">Votre identité a été vérifiée. Vous pouvez désormais recevoir des missions et régler vos prestations.</CAlert>
                </CPanel>
              ) : (
                <CPanel
                  title="Soumettre mon identification"
                  subtitle={caseData ? 'Complétez le dossier avec les informations et pièces demandées.' : 'Renseignez votre pièce d’identité et joignez les justificatifs.'}
                >
                  {caseData?.decisionReason ? <CAlert kind="warning">Motif de la demande de compléments : {caseData.decisionReason}</CAlert> : null}
                  <form onSubmit={(e) => { e.preventDefault(); if (identity.documentNumber.trim()) setStep(2); }}>
                    <div className="cp-form-section">
                      <h3>Informations personnelles</h3>
                      <div className="cp-form-grid">
                        <label className="cp-field"><span>Prénom *</span><input className="cp-input" value={personal.firstName} onChange={(e) => setPersonal({ ...personal, firstName: e.target.value })} required /></label>
                        <label className="cp-field"><span>Nom *</span><input className="cp-input" value={personal.lastName} onChange={(e) => setPersonal({ ...personal, lastName: e.target.value })} required /></label>
                        <label className="cp-field"><span>E-mail</span><input className="cp-input" value={user?.email ?? ''} readOnly /></label>
                        <label className="cp-field"><span>Téléphone</span><input className="cp-input" value={personal.phone} onChange={(e) => setPersonal({ ...personal, phone: e.target.value })} placeholder="+242 06 000 00 00" /></label>
                      </div>
                      <p className="cp-hint">Vos nom, prénom et téléphone sont mis à jour sur votre compte lors de la soumission. L'adresse e-mail se modifie dans <button type="button" className="cp-link" onClick={() => navigate('/espace-client/parametres')}>Paramètres</button>.</p>
                    </div>

                    <div className="cp-form-section">
                      <h3>Pièce d'identité</h3>
                      <div className="cp-form-grid">
                        <label className="cp-field">
                          <span>Type de document *</span>
                          <select className="cp-select" value={identity.documentType} onChange={(e) => setIdentity({ ...identity, documentType: e.target.value })}>
                            {ID_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </label>
                        <label className="cp-field">
                          <span>Numéro de la pièce *</span>
                          <input className="cp-input" value={identity.documentNumber} onChange={(e) => setIdentity({ ...identity, documentNumber: e.target.value })} required />
                        </label>
                        <label className="cp-field"><span>Date de délivrance</span><input type="date" className="cp-input" value={identity.issuedAt} onChange={(e) => setIdentity({ ...identity, issuedAt: e.target.value })} /></label>
                        <label className="cp-field"><span>Date d'expiration</span><input type="date" className="cp-input" value={identity.expiresAt} onChange={(e) => setIdentity({ ...identity, expiresAt: e.target.value })} /></label>
                      </div>
                    </div>

                    <div className="cp-form-section">
                      <h3>Localisation</h3>
                      <div className="cp-form-grid">
                        <label className="cp-field"><span>Pays</span><input className="cp-input" value={identity.country} onChange={(e) => setIdentity({ ...identity, country: e.target.value })} /></label>
                        <label className="cp-field"><span>Ville</span><input className="cp-input" value={identity.city} onChange={(e) => setIdentity({ ...identity, city: e.target.value })} /></label>
                      </div>
                      <label className="cp-field"><span>Adresse</span><input className="cp-input" value={identity.address} onChange={(e) => setIdentity({ ...identity, address: e.target.value })} placeholder="Rue, numéro, quartier" /></label>
                    </div>

                    <div className="cp-form-section">
                      <h3>Pièces justificatives</h3>
                      <p className="cp-hint" style={{ marginBottom: 10 }}>La pièce d'identité recto est obligatoire. Formats acceptés : PNG, JPEG, WebP ou PDF — 8 Mo maximum par fichier.</p>
                      {DOC_TYPES.map((doc) => (
                        <label className="cp-field" key={doc.value}>
                          <span>{doc.label}{doc.value === 'identity_front' ? ' *' : ''}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,application/pdf"
                            onChange={(e) => setFiles((prev) => ({ ...prev, [doc.value]: e.target.files?.[0] ?? null }))}
                            style={{ padding: 8 }}
                          />
                        </label>
                      ))}
                    </div>

                    <div className="cp-form-foot">
                      <span className="cp-hint">Un récapitulatif vous sera présenté avant l'envoi.</span>
                      <button type="submit" className="cp-btn cp-btn--primary" disabled={!identity.documentNumber.trim() || !files.identity_front || personal.firstName.trim().length < 2 || personal.lastName.trim().length < 2}>
                        Vérifier le dossier <FileUp size={15} />
                      </button>
                    </div>
                  </form>
                </CPanel>
              )}

              {/* Section demandée juste sous « Dossier en cours de vérification ». */}
              <CPanel title="Mes pièces et confidentialité" subtitle="Documents transmis, leur état et la protection de vos données.">
                {caseData && caseData.documents.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 12 }}>
                    {caseData.documents.map((d) => (
                      <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 10px', border: '1px solid var(--cp-line)', borderRadius: 9 }}>
                        <UserRound size={14} />
                        <span style={{ flex: 1, fontSize: 12.2 }}>{DOC_TYPES.find((t) => t.value === d.document_type)?.label ?? d.document_type}<small className="cp-hint" style={{ display: 'block' }}>{d.original_name ?? 'Pièce'}</small></span>
                        {d.file_public_id ? (
                          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={downloading === d.file_public_id} onClick={() => void downloadDoc(d.file_public_id!, d.original_name ?? 'document')}>
                            <Download size={13} />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="cp-hint" style={{ marginBottom: 10 }}>Aucune pièce transmise pour le moment.</p>
                )}
                <div className="cp-row" style={{ alignItems: 'flex-start', gap: 8 }}>
                  <ShieldCheck size={17} style={{ flex: 'none', color: 'var(--cp-primary)', marginTop: 1 }} />
                  <p className="cp-hint" style={{ margin: 0 }}>
                    Vos pièces sont stockées de façon privée et ne sont consultables que par les agents de vérification habilités. Chaque consultation est journalisée.
                  </p>
                </div>
              </CPanel>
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

          {caseData && !sending && status !== 'approved' ? (
            <button type="button" className="cp-link" style={{ marginTop: 14 }} onClick={resetForm}>Réinitialiser le formulaire</button>
          ) : null}
        </>
      )}
    </>
  );
}
