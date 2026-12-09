// Profil professionnel du prestataire — informations personnelles, présentation,
// disponibilité, avis reçus et note/commentaire dès qu'une mission est terminée.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Edit3, Eye, EyeOff, Loader, MapPin, ShieldCheck, Star, MessageSquare, X } from 'lucide-react';
import { profileApi, providersApi, reviewsApi, usersApi, type ProviderProfile, type ProviderRow, type ReviewDoc } from '../../api/endpoints';
import { Button, Empty, PageHeader, Spinner } from '../../components/ui';
import { StatusBadge } from '../client-particulier/client-ui';
const ENTITY_LABELS: Record<string, string> = { provider: 'Prestataire', client: 'Client', admin: 'Administrateur' };
function ErrorMessage({ children }: { children: React.ReactNode }) { return <div className="error-msg">{children}</div>; }
function errMessage(err: unknown): string { return err instanceof Error ? err.message : 'Erreur inconnue'; }
import './prestataire.css';
import { useAvatarUrl } from '../../common/hooks/useAvatarUrl';

function displayName(p: ProviderProfile | null): string {
  if (!p) return 'Profil';
  return `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim() || p.businessName || p.publicId || 'Profil';
}

export function ProviderProfilePage() {
  const { id } = useParams<{ id?: string }>();
  const currentPublicId: string | null = null;

  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [row, setRow] = useState<ProviderRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [me, setMe] = useState<any>(null);
  const [publicForm, setPublicForm] = useState({ isVisible: true, professionalTitle: '', city: '', zone: '', bio: '' });
  const [savingPublic, setSavingPublic] = useState(false);
  const [publicMsg, setPublicMsg] = useState('');
  const [realizations, setRealizations] = useState<any[]>([]);
  const [realForm, setRealForm] = useState({ title: '', description: '', file: null as File | null });
  const [addingReal, setAddingReal] = useState(false);
  const [realMsg, setRealMsg] = useState('');
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const avatarUrl = useAvatarUrl(me?.user?.avatarUrl ?? null);

  const refreshMe = async () => {
    try {
      const raw = await providersApi.me();
      setMe(raw);
      const p: any = (raw as any)?.user ?? {};
      const prof: any = (raw as any)?.professional ?? {};
      setPublicForm({
        isVisible: Boolean((raw as any)?.isVisible ?? true),
        professionalTitle: String(prof?.professionalTitle ?? ''),
        city: String(p?.city ?? ''),
        zone: String(p?.zone ?? ''),
        bio: String((raw as any)?.profile?.bio ?? ''),
      });
      const r = await providersApi.realizations();
      setRealizations(Array.isArray((r as any)?.realizations) ? (r as any).realizations : []);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    setLoading(true);
    setError('');
    Promise.all([
      id ? providersApi.profile(id).catch(() => null) : profileApi.me().then((r) => r as unknown as ProviderProfile).catch(() => null),
      id ? providersApi.search({ q: id ?? '' }).then((d) => (Array.isArray(d?.items) ? d.items[0] ?? null : null)).catch(() => null) : Promise.resolve(null),
    ]).then(([prof, rowData]) => {
      if (prof) setProfile(prof as ProviderProfile);
      if (rowData) setRow(rowData as ProviderRow);
      setLoading(false);
    }).catch(() => setLoading(false));
    if (!id) refreshMe();
  }, [id, currentPublicId]);

  const avatar = useMemo(() => null, [profile, row]);
  const name = useMemo(() => displayName(profile ?? (row as unknown as ProviderProfile | null)), [profile, row]);
  const kycStatus = profile?.kycStatus ?? row?.kyc_status;

  /* ---------- Mes avis ---------- */
  const [reviews, setReviews] = useState<ReviewDoc[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewForm, setReviewForm] = useState<{ rating: number; comment: string } | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');

  useEffect(() => {
    if (!profile?.publicId && !row?.public_id) return;
    const target = (profile?.publicId ?? row?.public_id) as string;
    reviewsApi.reviewsFor(target).then((d) => {
      setReviews(Array.isArray(d?.items) ? d.items : []);
    }).finally(() => setReviewsLoading(false));
  }, [profile, row]);

  const submitReview = async () => {
    if (!reviewForm || reviewForm.rating < 1 || !profile?.publicId) return;
    setSubmittingReview(true);
    setReviewError('');
    try {
      await reviewsApi.addReview(profile!.publicId, reviewForm.rating, reviewForm.comment ?? '');
      setReviewForm(null);
      await reviewsApi.reviewsFor(profile!.publicId).then((d) => {
        setReviews(Array.isArray(d?.items) ? d.items : []);
      });
    } catch (err) {
      setReviewError(errMessage(err) ?? 'Impossible d\u2019enregistrer votre avis.');
    } finally {
      setSubmittingReview(false);
    }
  };

  /* ---------- Disponibilité ---------- */
  const [editingAvailability, setEditingAvailability] = useState(false);
  const [editingAvailabilityError, setEditingAvailabilityError] = useState('');
  const availabilityOptions = [
    { value: 'fulltime', label: 'Disponible' },
    { value: 'parttime', label: 'Partiellement disponible' },
    { value: 'unavailable', label: 'Indisponible' },
  ] as const;
  const currentAvailability = useMemo(() => {
    const raw = profile?.availability ?? row?.work_mode ?? '';
    if (raw === 'fulltime') return availabilityOptions[0];
    if (raw === 'parttime') return availabilityOptions[1];
    if (raw === 'unavailable' || raw === 'on_demandé') return availabilityOptions[2];
    return null;
  }, [profile, row]);

  const saveAvailability = async (next: typeof availabilityOptions[number]) => {
    if (!profile?.publicId) return;
    setSaving(true);
    setEditingAvailabilityError('');
    try {
      await profileApi.update({ availability: next.value });
      setProfile((p) => (p ? { ...p, availability: next.value } : p));
      setEditingAvailability(false);
    } catch (err) {
      setEditingAvailabilityError(errMessage(err) ?? 'Impossible de modifier la disponibilité.');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- Mot de passe ---------- */
  const [changingPassword, setChangingPassword] = useState(false);
  const [changePasswordForm, setChangePasswordForm] = useState({ current: '', password: '', confirm: '' });
  const [changePasswordError, setChangePasswordError] = useState('');
  const [pwdVisible, setPwdVisible] = useState({ current: false, password: false, confirm: false });

  const submitPasswordChange = async () => {
    setChangePasswordError('');
    if (!changePasswordForm.current || !changePasswordForm.password || changePasswordForm.password !== changePasswordForm.confirm) {
      setChangePasswordError('Vérifiez vos informations.');
      return;
    }
    setChangingPassword(true);
    try {
      await profileApi.changePassword(changePasswordForm.current, changePasswordForm.password);
      setChangePasswordForm({ current: '', password: '', confirm: '' });
      setChangingPassword(false);
    } catch (err) {
      setChangePasswordError(errMessage(err) ?? 'Impossible de modifier le mot de passe.');
      setChangingPassword(false);
    }
  };

  const savePublic = async () => {
    setSavingPublic(true);
    setPublicMsg('');
    try {
      await providersApi.updateMe({
        isVisible: publicForm.isVisible,
        city: publicForm.city,
        zone: publicForm.zone,
        bio: publicForm.bio,
        professional: { professionalTitle: publicForm.professionalTitle },
      });
      await refreshMe();
      setPublicMsg('Informations enregistrées.');
    } catch (err) {
      setPublicMsg(errMessage(err) ?? 'Erreur');
    } finally {
      setSavingPublic(false);
    }
  };

  const uploadAvatar = async (file: File | undefined) => {
    if (!file) return;
    setSaving(true);
    setError('');
    try {
      await usersApi.uploadAvatar(file);
      await refreshMe();
    } catch (err) {
      setError(errMessage(err) ?? 'Impossible de mettre à jour la photo.');
    } finally {
      setSaving(false);
    }
  };

  const removeAvatar = async () => {
    setSaving(true);
    try {
      await usersApi.removeAvatar();
      await refreshMe();
    } catch (err) {
      setError(errMessage(err) ?? 'Impossible de retirer la photo.');
    } finally {
      setSaving(false);
    }
  };

  const addRealization = async () => {
    if (!realForm.title.trim()) { setRealMsg('Titre obligatoire'); return; }
    if (realizations.length >= 8) { setRealMsg('Maximum 8 réalisations'); return; }
    setAddingReal(true);
    setRealMsg('');
    try {
      await providersApi.addRealization(realForm.title.trim(), realForm.description.trim() || undefined, realForm.file);
      setRealForm({ title: '', description: '', file: null });
      await refreshMe();
      setRealMsg('Réalisation ajoutée.');
    } catch (err) {
      setRealMsg(errMessage(err) ?? 'Erreur');
    } finally {
      setAddingReal(false);
    }
  };

  const deleteRealization = async (id: number) => {
    try {
      await providersApi.deleteRealization(id);
      await refreshMe();
    } catch (err) {
      setRealMsg(errMessage(err) ?? 'Erreur');
    }
  };

  const publicLink = `${window.location.origin}/prestataire/${me?.user?.publicId ?? profile?.publicId ?? ''}`;

  if (loading) return <Spinner label="Chargement du profil..." />;
  if (error) return <ErrorMessage>{error}</ErrorMessage>;

  return (
    <div className="provider-profile">
      <PageHeader
        title="Mon profil professionnel"
        subtitle={profile?.publicId ? `Prestataire ${displayName(profile)}` : name}
      >
        <div className="provider-profile__actions">
          <Button variant="secondary" onClick={() => window.location.replace('/parametres-compte')}>
            <Edit3 size={14} /> Paramètres du compte
          </Button>
        </div>
      </PageHeader>

      <div className="provider-profile__blocks" style={{ display: 'grid', gap: 16, marginBottom: 24 }}>
        {/* Bloc 1 + 3 : Informations publiques + photo/lien */}
        <section className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 260 }}>
              <h3>Informations publiques</h3>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0' }}>
                <input type="checkbox" checked={publicForm.isVisible} onChange={(e) => setPublicForm({ ...publicForm, isVisible: e.target.checked })} />
                Profil visible dans l'annuaire
              </label>
              <div className="field" style={{ marginBottom: 8 }}>
                <span>Métier</span>
                <input value={publicForm.professionalTitle} onChange={(e) => setPublicForm({ ...publicForm, professionalTitle: e.target.value })} placeholder="Métier exercé" />
              </div>
              <div className="field" style={{ marginBottom: 8 }}>
                <span>Ville</span>
                <select value={publicForm.city} onChange={(e) => setPublicForm({ ...publicForm, city: e.target.value })}>
                  <option value="">-- choisir --</option>
                  {['Brazzaville','Pointe-Noire','Dolisie','Kayi','Ouesso','Oyo','Mvoundou','Madzingo','Sibiti','Nkala','Djambala','Ewo','Gomboma','Mossendjo'].map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
              <div className="field" style={{ marginBottom: 8 }}>
                <span>Quartier / arrondissement</span>
                <input value={publicForm.zone} onChange={(e) => setPublicForm({ ...publicForm, zone: e.target.value })} />
              </div>
              <div className="field" style={{ marginBottom: 8 }}>
                <span>Présentation</span>
                <textarea value={publicForm.bio} onChange={(e) => setPublicForm({ ...publicForm, bio: e.target.value })} rows={4} />
              </div>
              <button className="btn btn--primary" disabled={savingPublic} onClick={() => void savePublic()}>{savingPublic ? 'Enregistrement...' : 'Enregistrer'}</button>
              {publicMsg && <p style={{ marginTop: 8 }}>{publicMsg}</p>}
            </div>
            {/* Bloc 3 : photo + lien */}
            <div style={{ minWidth: 220, textAlign: 'center' }}>
              <div style={{ width: 96, height: 96, borderRadius: '50%', overflow: 'hidden', margin: '0 auto 8px', background: '#eee' }}>
                {avatarUrl ? <img src={avatarUrl} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ lineHeight: '96px', fontSize: 32 }}>{(profile?.firstName ?? 'P').charAt(0)}</span>}
              </div>
              <input ref={avatarInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => void uploadAvatar(e.target.files?.[0])} />
              <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
                <button className="btn btn--secondary" onClick={() => avatarInputRef.current?.click()}>Ajouter/Modifier photo</button>
                <button className="btn btn--secondary" onClick={() => void removeAvatar()}>Retirer</button>
              </div>
              <div style={{ fontSize: 12, wordBreak: 'break-all', marginBottom: 8 }}>{publicLink}</div>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button className="btn btn--secondary" onClick={() => navigator.clipboard.writeText(publicLink)}>Copier le lien</button>
                <a className="btn btn--primary" href={publicLink} target="_blank" rel="noreferrer">Voir ma page</a>
              </div>
            </div>
          </div>
        </section>

        {/* Bloc 2 : Réalisations */}
        <section className="card" style={{ padding: 16 }}>
          <h3>Réalisations</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            {realizations.map((r) => (
              <div key={r.id} style={{ border: '1px solid #eee', borderRadius: 8, padding: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
                {r.photoFileId && <img src={`/api/v1/providers/realizations/${r.id}/photo`} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 6 }} />}
                <div style={{ flex: 1 }}>
                  <strong>{r.title}</strong>
                  {r.description && <p style={{ margin: 0, fontSize: 13 }}>{r.description}</p>}
                </div>
                <button className="btn btn--secondary" onClick={() => void deleteRealization(r.id)}>Supprimer</button>
              </div>
            ))}
          </div>
          <details>
            <summary>Ajouter une réalisation</summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
              <input type="file" accept="image/*" onChange={(e) => setRealForm({ ...realForm, file: e.target.files?.[0] ?? null })} />
              <input placeholder="Titre (obligatoire)" value={realForm.title} onChange={(e) => setRealForm({ ...realForm, title: e.target.value })} />
              <textarea placeholder="Description (facultative)" value={realForm.description} onChange={(e) => setRealForm({ ...realForm, description: e.target.value })} rows={2} />
              <button className="btn btn--primary" disabled={addingReal} onClick={() => void addRealization()}>{addingReal ? 'Ajout...' : 'Ajouter la réalisation'}</button>
              {realMsg && <p>{realMsg}</p>}
            </div>
          </details>
        </section>
      </div>

      <div className="provider-profile__grid">
        {/* ---------- Colonne de gauche : identité + présentation ---------- */}
        <section className="provider-profile__left">
          <div className="provider-profile__identity">
            <div className="provider-profile__avatar-row">
              <div className="provider-profile__avatar">{name.charAt(0)}</div>
              <div>
                <h2 className="provider-profile__name">{name}</h2>
                <p className="provider-profile__meta">
                  {profile?.businessName ?? row?.business_name ?? ''}
                </p>
              </div>
            </div>

            <dl className="provider-profile__info">
              <div>
                <dt>Entreprise</dt>
                <dd>{profile?.businessName ?? row?.business_name ?? '—'}</dd>
              </div>
              <div>
                <dt>Spécialité</dt>
                <dd>{profile?.specialties?.[0]?.name ?? row?.specialties?.[0] ?? '—'}</dd>
              </div>
              <div>
                <dt>Domaines d\u2019intervention</dt>
                <dd>
                  {(profile?.specialties?.slice(1)?.map((s) => s.name).join(', ') ?? row?.specialties ?? '—') ||
                    (profile?.serviceAreas?.[0] ?? row?.service_areas?.[0] ?? '—')}
                </dd>
              </div>
              <div>
                <dt>Localisation</dt>
                <dd>
                  {profile?.serviceAreas?.[0] ?? row?.service_areas?.[0] ?? '—'}
                  {profile?.serviceAreas?.length ? profile.serviceAreas.length : row?.service_areas ? row.service_areas.split(' · ').length : 0} zone
                  {profile?.serviceAreas?.length ? profile.serviceAreas.length - 1 : row?.service_areas ? row.service_areas.split(' · ').length - 1 : 0 > 0 ? `(${profile?.serviceAreas?.length ? profile.serviceAreas.length - 1 : row?.service_areas ? row.service_areas.split(' · ').length - 1 : 0} autres)` : ''}
                </dd>
              </div>
            </dl>
          </div>

          <div className="provider-profile__summary card">
            <h3 className="provider-profile__section-title">Présentation professionnelle</h3>
            <p className="provider-profile__bio">{profile?.bio ?? row?.bio ?? 'Aucune présentation renseignée.'}</p>
            <div className="provider-profile__dossier">
              <StatusBadge status={kycStatus ?? ''} />
              <span className="provider-profile__dossier-text">
                {kycStatus === 'approved' ? 'Dossier KYC validé' : kycStatus === 'rejected' ? 'Dossier KYC rejeté' : 'Vérification KYC en cours'}
              </span>
            </div>
          </div>

          {/* Partie facultative : justificatif de formation/compétence */}
          <div className="provider-profile__proof card">
            <h3 className="provider-profile__section-title">Justificatif professionnel <span className="muted">(facultatif)</span></h3>
            <p className="provider-profile__help">Importez une image ou un document attestant d\u2019une formation ou d\u2019une compétence professionnelle.</p>
            <input
              type="file"
              accept="image/png,image/jpeg,application/pdf"
              className="provider-profile__proof-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (!profile?.publicId) return;
                setSaving(true);
                setError('');
                profileApi.uploadProof(file)
                  .then(() => setError(''))
                  .catch((err) => setError(errMessage(err) ?? 'Impossible d\u2019importer le justificatif.'))
                  .finally(() => setSaving(false));
              }}
            />
            {saving ? <Spinner label="Importation..." /> : error ? <ErrorMessage>{error}</ErrorMessage> : null}
          </div>
        </section>

        {/* ---------- Colonne de droite : disponibilité + Mes avis + mot de passe ---------- */}
        <aside className="provider-profile__right">
          <div className="provider-profile__card">
            <div className="provider-profile__row">
              <div className="provider-profile__field">
                <label className="provider-profile__field-label">Adresse physique</label>
                <input
                  className="provider-profile__field-input"
                  value={profile?.address ?? ''}
                  readOnly
                  placeholder="Ex. : 25 avenue de la Paix, Brazzaville"
                />
              </div>
              <div className="provider-profile__field provider-profile__field--sm">
                <Button variant="secondary" onClick={() => window.location.replace('/parametres-compte')}>
                  <Edit3 size={14} /> Changer de mot de passe
                </Button>
              </div>
            </div>

            <div className="provider-profile__availability">
              {editingAvailability ? (
                <div className="provider-profile__availability-edit">
                  <div className="provider-profile__radio-group">
                    {availabilityOptions.map((opt) => (
                      <label key={opt.value} className="provider-profile__radio">
                        <input
                          type="radio"
                          name="availability"
                          value={opt.value}
                          checked={reviewForm ? false : currentAvailability?.value === opt.value}
                          onChange={() => {}}
                          disabled={saving}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="provider-profile__availability-actions">
                    <Button variant="secondary" onClick={() => setEditingAvailability(false)}>
                      Annuler
                    </Button>
                    <Button
                      variant="primary"
                     
                      onClick={() => {
                        if (!currentAvailability) return;
                        saveAvailability(currentAvailability);
                      }}
                      disabled={saving}
                    >
                      {saving ? 'Enregistrement...' : 'Enregistrer'}
                    </Button>
                  </div>
                  {editingAvailabilityError ? <ErrorMessage>{editingAvailabilityError}</ErrorMessage> : null}
                </div>
              ) : (
                <div className="provider-profile__availability-read">
                  <div className="provider-profile__availability-row">
                    <span className="provider-profile__label">Disponibilité</span>
                    {currentAvailability ? (
                      <span className="provider-profile__availability-value">{currentAvailability.label}</span>
                    ) : (
                      <span className="provider-profile__availability-value muted">Non déclaré</span>
                    )}
                  </div>
                  <Button
                    variant="secondary"
                   
                    onClick={() => setEditingAvailability(true)}
                  >
                    Modifier
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* ---------- Mes avis ---------- */}
          <div className="provider-profile__card">
            <h3 className="provider-profile__section-title">Mes avis</h3>
            <p className="provider-profile__help">
              Vous ne pouvez pas laisser d\u2019avis tant qu\u2019aucune mission n\u2019est terminée avec ce prestataire.
            </p>

            {reviewsLoading ? (
              <Spinner label="Chargement des avis..." />
            ) : reviews.length === 0 ? (
              <Empty>Aucun avis pour le moment.</Empty>
            ) : (
              <div className="provider-profile__reviews">
                {reviews.map((r) => (
                  <div key={r.publicId} className="provider-profile__review">
                    <div className="provider-profile__review-head">
                      <div className="provider-profile__review-stars">
                        {Array.from({ length: 5 }, (_, i) => (
                          <Star
                            key={i}
                            size={14}
                            fill={i < r.rating ? 'currentColor' : 'none'}
                            color={i < r.rating ? 'var(--star-active)' : 'var(--star-inactive)'}
                          />
                        ))}
                      </div>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="provider-profile__review-comment">{r.comment ?? '—'}</p>
                    <div className="provider-profile__review-meta">
                      <span>{ENTITY_LABELS[r.authorType ?? ''] ?? r.authorType}</span>
                      <span className="muted">·</span>
                      <span>{new Date(r.createdAt).toLocaleDateString('fr-FR')}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="provider-profile__review-form">
              <h4 className="provider-profile__review-form-title">Votre avis</h4>
              {reviewForm ? (
                <div className="provider-profile__review-form-open">
                  <div className="provider-profile__star-picker">
                    {Array.from({ length: 5 }, (_, i) => (
                      <button
                        key={i}
                        type="button"
                        className={`provider-profile__star ${i < reviewForm.rating ? 'provider-profile__star--on' : ''}`}
                        onClick={() => setReviewForm((f) => (f ? { ...f, rating: i + 1 } : null))}
                      >
                        <Star size={22} fill={i < reviewForm.rating ? 'currentColor' : 'none'} color={i < reviewForm.rating ? 'var(--star-active)' : 'var(--star-inactive)'} />
                      </button>
                    ))}
                  </div>
                  <textarea
                    className="provider-profile__review-textarea"
                    placeholder="Décrivez votre expérience..."
                    value={reviewForm.comment}
                    onChange={(e) => setReviewForm((f) => (f ? { ...f, comment: e.target.value } : null))}
                    rows={3}
                  />
                  <div className="provider-profile__review-form-actions">
                    <Button variant="secondary" onClick={() => setReviewForm(null)}>
                      Annuler
                    </Button>
                    <Button
                      variant="primary"
                     
                      onClick={submitReview}
                      disabled={submittingReview || reviewForm.rating < 1}
                    >
                      {submittingReview ? 'Envoi...' : 'Envoyer mon avis'}
                    </Button>
                  </div>
                  {reviewError ? <ErrorMessage>{reviewError}</ErrorMessage> : null}
                </div>
              ) : (
                <Button variant="secondary" disabled>
                  <MessageSquare size={14} /> Laisser un avis
                </Button>
              )}
            </div>
          </div>

          {/* ---------- Mot de passe ---------- */}
          <div className="provider-profile__card">
            <h3 className="provider-profile__section-title">Mot de passe</h3>
            {changingPassword ? (
              <div className="provider-profile__password-form">
                <div className="provider-profile__field">
                  <label className="provider-profile__field-label">Mot de passe actuel</label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <input
                      type={pwdVisible.current ? 'text' : 'password'}
                      className="provider-profile__field-input"
                      style={{ paddingRight: 40 }}
                      value={changePasswordForm.current}
                      onChange={(e) => setChangePasswordForm((f) => ({ ...f, current: e.target.value }))}
                      autoComplete="current-password"
                    />
                    <button type="button" onClick={() => setPwdVisible((v) => ({ ...v, current: !v.current }))} aria-label={pwdVisible.current ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 0, cursor: 'pointer', color: 'var(--cp-text-muted, #666)', padding: 4 }}>{pwdVisible.current ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                  </div>
                </div>
                <div className={`provider-profile__field ${changePasswordForm.password !== changePasswordForm.confirm ? 'provider-profile__field--error' : ''}`}>
                  <label className="provider-profile__field-label">Nouveau mot de passe</label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <input
                      type={pwdVisible.password ? 'text' : 'password'}
                      className="provider-profile__field-input"
                      style={{ paddingRight: 40 }}
                      value={changePasswordForm.password}
                      onChange={(e) => setChangePasswordForm((f) => ({ ...f, password: e.target.value }))}
                      autoComplete="new-password"
                      placeholder="Au moins 10 caractères, majuscule + chiffre"
                    />
                    <button type="button" onClick={() => setPwdVisible((v) => ({ ...v, password: !v.password }))} aria-label={pwdVisible.password ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 0, cursor: 'pointer', color: 'var(--cp-text-muted, #666)', padding: 4 }}>{pwdVisible.password ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                  </div>
                  {changePasswordForm.password && !/^[A-Za-z0-9]{10,}$/.test(changePasswordForm.password) && (
                    <small className="provider-profile__field-error">
                      Au moins 10 caractères
                    </small>
                  )}
                </div>
                <div className={`provider-profile__field ${changePasswordForm.password !== changePasswordForm.confirm ? 'provider-profile__field--error' : ''}`}>
                  <label className="provider-profile__field-label">Confirmer le nouveau mot de passe</label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <input
                      type={pwdVisible.confirm ? 'text' : 'password'}
                      className="provider-profile__field-input"
                      style={{ paddingRight: 40 }}
                      value={changePasswordForm.confirm}
                      onChange={(e) => setChangePasswordForm((f) => ({ ...f, confirm: e.target.value }))}
                      autoComplete="new-password"
                    />
                    <button type="button" onClick={() => setPwdVisible((v) => ({ ...v, confirm: !v.confirm }))} aria-label={pwdVisible.confirm ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 0, cursor: 'pointer', color: 'var(--cp-text-muted, #666)', padding: 4 }}>{pwdVisible.confirm ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                  </div>
                  {changePasswordForm.confirm && changePasswordForm.password !== changePasswordForm.confirm && (
                    <small className="provider-profile__field-error">Les mots de passe ne sont pas identiques</small>
                  )}
                </div>
                <div className="provider-profile__password-actions">
                  <Button variant="secondary" onClick={() => { setChangingPassword(false); setChangePasswordForm({ current: '', password: '', confirm: '' }); }}>
                    Annuler
                  </Button>
                  <Button variant="primary" onClick={submitPasswordChange} disabled={changingPassword}>
                    {changingPassword ? 'Modification...' : 'Modifier'}
                  </Button>
                </div>
                {changePasswordError ? <ErrorMessage>{changePasswordError}</ErrorMessage> : null}
              </div>
            ) : (
              <Button variant="secondary" onClick={() => setChangingPassword(true)}>
                <Edit3 size={14} /> Changer le mot de passe
              </Button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
