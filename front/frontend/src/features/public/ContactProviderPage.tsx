// Parcours de contact d'un prestataire — celui du prototype, branché sur les comptes
// et les demandes réels : type de client → création de compte / connexion → demande.
// Le prestataire sélectionné et le type de client sont conservés dans l'URL, donc
// résistants au retour, à la connexion et à l'inscription.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { publicProvidersApi, requestsApi, type PublicProvider } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { providerJob, providerName, PublicFooter, PublicHeader } from './PublicShell';
import './presentation.css';

type ClientType = 'individual' | 'company';
type Step = 'type' | 'account' | 'request' | 'sent';

const TYPE_LABELS: Record<ClientType, string> = {
  individual: 'Client particulier',
  company: 'Client entreprise',
};

const STEP_TITLES: Record<Step, { aside: string; text: string }> = {
  type: {
    aside: 'Votre demande, bien accompagnée.',
    text: 'Choisissez votre type de compte pour poursuivre votre demande auprès d’All Business.',
  },
  account: {
    aside: 'Bienvenue sur All Business.',
    text: 'Accédez à votre espace pour envoyer votre demande et suivre son évolution.',
  },
  request: {
    aside: 'Précisez votre besoin.',
    text: 'Votre demande sera transmise à All Business pour vérification et prise en charge.',
  },
  sent: {
    aside: 'Demande transmise.',
    text: 'All Business prend le relais : votre demande est enregistrée et suivie.',
  },
};

export function ContactProviderPage() {
  const { publicId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const typeParam = searchParams.get('type');
  const clientType: ClientType = typeParam === 'company' ? 'company' : typeParam === 'individual' ? 'individual' : 'individual';
  const hasType = typeParam === 'company' || typeParam === 'individual';

  const [provider, setProvider] = useState<PublicProvider | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [step, setStep] = useState<Step>(() => {
    if (!hasType) return 'type';
    return user ? (searchParams.get('step') === 'demande' ? 'request' : 'account') : 'account';
  });

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [budget, setBudget] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [createdReference, setCreatedReference] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    publicProvidersApi
      .profile(publicId)
      .then((data) => {
        if (cancelled) return;
        setProvider(data);
        setLocation((current) => current || data.city || '');
      })
      .catch(() => { if (!cancelled) setUnavailable(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [publicId]);

  /* L'étape affichée suit l'URL : elle survit au retour/avance du navigateur et
     à un rechargement, sans jamais perdre le type ni le prestataire sélectionné.
     Non connecté : type présent → étape compte, sinon étape type.
     Connecté : step=demande → formulaire de demande, sinon étape compte.
     L'étape « sent » (confirmation) reste locale : elle ne se rejoue pas au retour. */
  useEffect(() => {
    if (step === 'sent') return;
    if (!hasType) { setStep('type'); return; }
    if (user) { setStep(searchParams.get('step') === 'demande' ? 'request' : 'account'); return; }
    setStep('account');
  }, [hasType, user, searchParams, step]);

  const providerLabel = provider ? providerName(provider) : 'ce prestataire';
  const aside = STEP_TITLES[step];

  const setType = (type: ClientType) => {
    const next = new URLSearchParams(searchParams);
    next.set('type', type);
    next.delete('step');
    // Push (et non replace) : le retour navigateur ramène à l'étape précédente.
    setSearchParams(next);
    setStep('account');
  };

  const goToAccountStep = () => {
    if (!hasType) setStep('type');
    else setStep('account');
  };

  const goRegister = () => {
    const target = `/contacter/${publicId}?type=${clientType}&step=demande`;
    navigate(`/register?profile=${clientType === 'company' ? 'company' : 'individual'}&redirect=${encodeURIComponent(target)}`);
  };

  const goLogin = () => {
    const target = `/contacter/${publicId}?type=${clientType}&step=demande`;
    navigate('/login', { state: { from: target } });
  };

  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const budgetValue = budget.trim() === '' ? undefined : Number(budget.replace(/\s/g, ''));
      const request = await requestsApi.create({
        title: title.trim(),
        description: description.trim(),
        location: location.trim(),
        budgetFcfa: budgetValue && Number.isFinite(budgetValue) ? Math.round(budgetValue) : undefined,
        contactPhone: phone.trim() || undefined,
        constraintsText: `Prestataire souhaité depuis son profil public : ${providerLabel}${provider ? ` (${provider.publicId})` : ''}`,
      });
      setCreatedReference(request.reference || request.publicId);
      setStep('sent');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "La demande n'a pas pu être transmise. Réessayez.");
    } finally {
      setBusy(false);
    }
  };

  const requestHref = useMemo(
    () => (clientType === 'company' ? '/espace-entreprise/demandes' : '/espace-client/demandes'),
    [clientType],
  );

  return (
    <div className="ab-pub">
      <PublicHeader active="providers" />

      <main className="ab-contact">
        <div className="ab-contact__layout">
          <aside className="ab-contact__aside">
            <Link className="ab-brand ab-brand--light" to="/">
              <span className="ab-brand__logo-wrap"><img className="ab-brand__logo" src="/img/logo-officiel.jpg" alt="Logo All Business" width={371} height={226} loading="lazy" decoding="async" /></span>
              <span className="ab-brand__name">
                ALL <b>BUSINESS</b>
                <small>La mise en relation, autrement</small>
              </span>
            </Link>
            <span className="ab-eyebrow">VOTRE ESPACE ALL BUSINESS</span>
            <h2>{aside.aside}</h2>
            <p>{aside.text}</p>
            <div className="ab-contact__aside-note">Un parcours simple, un interlocuteur et un suivi organisé.</div>
          </aside>

          <div className="ab-contact__panel">
            <button
              type="button"
              className="ab-back-link"
              onClick={() => {
                if (step === 'account') {
                  // navigate(-1) remonte proprement dans l'historique du parcours
                  // (sans type dans l'URL → l'effet ci-dessus réaffiche l'étape type).
                  navigate(-1);
                  setStep('type');
                  return;
                }
                if (step === 'request') { setStep('account'); return; }
                navigate(`/professionnels/${publicId}`);
              }}
            >
              ← {step === 'type' ? 'Retour au profil' : step === 'sent' ? "Retour à l'annuaire" : 'Retour'}
            </button>

            {loading ? <p className="ab-contact__lead">Chargement du prestataire…</p> : null}

            {!loading && (unavailable || !provider) ? (
              <div>
                <h2>Profil indisponible</h2>
                <p className="ab-contact__lead">
                  Ce prestataire n'est pas disponible publiquement pour le moment.
                </p>
                <Link className="ab-btn ab-btn--primary" to="/professionnels">Voir l'annuaire</Link>
                <Link className="ab-btn ab-btn--outline" to="/" style={{ marginLeft: 8 }}>Retour à l'accueil</Link>
              </div>
            ) : null}

            {!loading && provider && step === 'type' ? (
              <>
                <span className="ab-eyebrow">CONTINUER VOTRE DEMANDE</span>
                <h2>Vous souhaitez contacter ce prestataire ?</h2>
                <p className="ab-contact__lead">Sélectionnez le type de compte qui correspond à votre situation.</p>
                <div className="ab-note">
                  Prestataire sélectionné : <b>{providerLabel}</b> · {providerJob(provider)}
                </div>
                <div className="ab-account-types">
                  <button type="button" className="ab-account-type" onClick={() => setType('individual')}>
                    <span className="ab-type-icon">⌂</span>
                    <b>Client particulier</b>
                    <small>Pour un besoin personnel ou familial</small>
                  </button>
                  <button type="button" className="ab-account-type" onClick={() => setType('company')}>
                    <span className="ab-type-icon">▦</span>
                    <b>Client entreprise</b>
                    <small>Pour les besoins de votre organisation</small>
                  </button>
                </div>
                <p className="ab-hint">Vous pourrez choisir de créer un compte ou de vous connecter à l'étape suivante.</p>
                <Link className="ab-back-link" to={`/professionnels/${publicId}`} style={{ marginTop: 16 }}>
                  Revenir au profil de {providerLabel}
                </Link>
              </>
            ) : null}

            {!loading && provider && step === 'account' ? (
              <>
                <span className="ab-eyebrow">{TYPE_LABELS[clientType].toUpperCase()}</span>
                <h2>Comment souhaitez-vous continuer ?</h2>
                <p className="ab-contact__lead">
                  Créez votre compte ou connectez-vous pour accéder à votre espace{' '}
                  {TYPE_LABELS[clientType].toLocaleLowerCase('fr')}.
                </p>
                <div className="ab-note">Votre choix est conservé : <b>{providerLabel}</b></div>
                <div className="ab-choice-actions">
                  <button type="button" className="ab-btn ab-btn--primary" onClick={goRegister}>Créer un compte</button>
                  <button type="button" className="ab-btn ab-btn--outline" onClick={goLogin}>J'ai déjà un compte</button>
                </div>
                <div className="ab-form-bottom">
                  Type de compte sélectionné : <b>{TYPE_LABELS[clientType]}</b>
                  <br />
                  <button type="button" className="ab-inline-link" onClick={goToAccountStep}>Changer de type de compte</button>
                </div>
              </>
            ) : null}

            {!loading && provider && step === 'request' ? (
              <>
                <span className="ab-eyebrow">DEMANDE DE PRESTATION</span>
                <h2>Décrivez votre besoin</h2>
                <p className="ab-contact__lead">
                  Le prestataire sélectionné est conservé. Ajoutez les informations utiles pour permettre à
                  All Business d'étudier votre demande.
                </p>
                <div className="ab-note">
                  Prestataire sélectionné : <b>{providerLabel}</b> · {providerJob(provider)}
                </div>
                {error ? <div className="ab-error">{error}</div> : null}
                <form onSubmit={submitRequest}>
                  <div className="ab-field">
                    <label htmlFor="request-title">Objet de la demande *</label>
                    <input
                      id="request-title"
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      required
                      minLength={4}
                      placeholder="Ex. Réparation d'une installation"
                    />
                  </div>
                  <div className="ab-field">
                    <label htmlFor="request-description">Description du besoin *</label>
                    <textarea
                      id="request-description"
                      rows={4}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      required
                      minLength={10}
                      placeholder="Décrivez votre besoin et les détails utiles"
                    />
                  </div>
                  <div className="ab-form-grid">
                    <div className="ab-field">
                      <label htmlFor="request-city">Ville d'intervention *</label>
                      <select id="request-city" value={location} onChange={(event) => setLocation(event.target.value)} required>
                        <option value="">Sélectionner</option>
                        {['Brazzaville', 'Pointe-Noire', 'Dolisie', 'Autre'].map((city) => (
                          <option key={city} value={city}>{city}</option>
                        ))}
                        {location && !['Brazzaville', 'Pointe-Noire', 'Dolisie', 'Autre'].includes(location) ? (
                          <option value={location}>{location}</option>
                        ) : null}
                      </select>
                    </div>
                    <div className="ab-field">
                      <label htmlFor="request-budget">Budget indicatif (FCFA)</label>
                      <input
                        id="request-budget"
                        inputMode="numeric"
                        value={budget}
                        onChange={(event) => setBudget(event.target.value)}
                        placeholder="Facultatif"
                      />
                    </div>
                  </div>
                  <div className="ab-field">
                    <label htmlFor="request-phone">Téléphone de contact (facultatif)</label>
                    <input
                      id="request-phone"
                      inputMode="tel"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="Numéro joignable pour cette demande"
                    />
                  </div>
                  <button type="submit" className="ab-btn ab-btn--primary ab-submit" disabled={busy}>
                    {busy ? 'Transmission…' : 'Transmettre ma demande'}
                  </button>
                  <p className="ab-hint">
                    Votre demande est transmise à All Business, qui vérifie les informations et organise la prise en charge.
                  </p>
                </form>
              </>
            ) : null}

            {!loading && step === 'sent' ? (
              <>
                <div className="ab-success-icon">✓</div>
                <span className="ab-eyebrow">DEMANDE ENREGISTRÉE</span>
                <h2>Votre demande a été transmise.</h2>
                <p className="ab-contact__lead">
                  La demande {createdReference ? <b>{createdReference}</b> : null} est enregistrée avec le prestataire
                  souhaité <b>{providerLabel}</b>. All Business vérifie les informations puis organise la prise en charge.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <Link className="ab-btn ab-btn--primary" to={requestHref}>Suivre ma demande</Link>
                  <Link className="ab-btn ab-btn--outline" to="/">Retour à l'accueil</Link>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
