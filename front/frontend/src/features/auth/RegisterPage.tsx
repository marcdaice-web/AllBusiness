// Inscription + vérification OTP (§5.1).
// Par profil sélectionné sur l'accueil (?profile=…, verrouillé) ou /register.
// Flux vérifié le 30/10 (verify-refonte30.tmp.js, 38/38) :
//   1 Identité → 2 Activité (ou Récapitulatif direct pour le client particulier, 30/10)
//   → Récapitulatif (3 questions + consentement légal) → « Se connecter »
//     (particulier/prestataire/vendeur) ou « Envoyer » (entreprise) → OTP e-mail
//     → session ouverte automatiquement avec les identifiants saisis.
// Prestataire : secteur du catalogue réel + sous-catégories en CHIPS (suggestions
// cliquables + déclaration libre) ; localisation Congo-Brazzaville (villes du Congo,
// zones multiples OU toute la ville, mode d'intervention).
// Vendeur : types de produits en CHIPS + jusqu'à 2 photos (aperçu + retrait).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { authApi, catalogApi, type CatalogNode } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Button } from '../../components/ui';
import { LegalViewer } from '../../components/LegalViewer';
import { Eye, EyeOff } from 'lucide-react';
import {
  COUNTRIES,
  citiesFor,
  dialCodeFor,
  isBirthDateAccepted,
  latestAllowedBirthDate,
  nationalityFor,
  normalizePhoneFor,
  phoneErrorFor,
  phoneExampleFor,
} from '@shared/geo';
import './auth.css';

/* ---------- Référentiels ---------- */

/** Types de produits du vendeur (30/10 — chips multi-sélection). */
const PRODUCT_TYPES = [
  'Vêtements',
  'Chaussures',
  'Appareils électroniques',
  'Ordinateurs',
  'Téléphones',
  'Meubles',
  'Accessoires de cuisine',
  'Produits ménagers',
  'Produits alimentaires',
  'Cosmétiques',
  'Autre',
] as const;

/* Pays, nationalités, villes, formats de téléphone et contrôle d'âge proviennent du
   référentiel PARTAGÉ `@shared/geo` — la même source que le serveur, de sorte que le
   formulaire et l'API appliquent exactement les mêmes règles (5 pays : Congo, RDC,
   Gabon, Cameroun, République centrafricaine). */

/** Zones / quartiers suggérés (clic pour sélectionner, « toute la ville » possible) :
   les 9 vrais arrondissements de Brazzaville ( Correction ngaliema n'est PAS un arrondissement,
   Djiri et Moungali [sont] des arrondissements — 01/11). */
const CITY_ZONES: Record<string, string[]> = {
  Brazzaville: ['Makélékélé', 'Bacongo', 'Poto-Poto', 'Moungali', 'Ouenzé', 'Talangaï', 'Mfilou', 'Madibou', 'Djiri'],
  'Pointe-Noire': ['Centreville', 'Monnéo', 'Nsonsa', 'Loandjili', 'Ngoyo', 'Tchinioumou'],
};

const WORK_MODES = [
  { value: 'freelance', label: 'Freelance', hint: 'Projets ponctuels, facturation à la prestation' },
  { value: 'distance', label: 'À distance', hint: 'Travail à distance, livrable envoyé en ligne' },
  { value: 'onsite', label: 'Chez le client', hint: 'Intervention sur le site du client' },
] as const;

const PROFILE_LABELS: Record<string, string> = {
  individual: 'Client particulier',
  provider: 'Prestataire',
  company: 'Client entreprise',
  vendeur: 'Vendeur',
};

const STEP_LABELS: Record<string, string[]> = {
  individual: ['Identité', 'Récapitulatif'],
  provider: ['Identité', 'Activité', 'Récapitulatif'],
  company: ['Identité', 'Entreprise', 'Récapitulatif'],
  vendeur: ['Identité', 'Boutique', 'Récapitulatif'],
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ---------- Normalisations (validées aussi côté serveur, §5.1) ---------- */

/** Nom : MAJUSCULES, lettres accentuées/apostrophes/traités d'union/espaces uniquement. */
const normalizeLastName = (raw: string) =>
  raw.toUpperCase().replace(/[^A-ZÀ-ÖØ-Þ'’ \-]/g, '').slice(0, 100);

/** Prénom : première lettre majuscule, même alphabet que le nom. */
const capitalizeFirst = (raw: string) => {
  const v = raw
    .replace(/[^A-Za-zÀ-ÖØ-öø-ÿ'’ \-]/g, '')
    .replace(/(^|[\s'\-])([a-zà-öø-ÿ])/g, (_m, sep, c) => sep + c.toUpperCase())
    .slice(0, 100);
  return v.charAt(0).toUpperCase() + v.slice(1);
};

/** Format dynamique d'affichage selon le pays sélectionné (indicatif + placeholder). */
const countryFormatForPhone = (countryValue: string): { prefix: string; placeholder: string } => ({
  prefix: dialCodeFor(countryValue),
  placeholder: phoneExampleFor(countryValue),
});

/** Numéro saisi : indicatif retiré, format NATIONAL conservé (06 980 64 68). */
const normalizePhoneDigits = (raw: string, countryValue?: string): string =>
  normalizePhoneFor(raw, countryValue ?? 'Congo');

/** Message d'erreur du champ téléphone pour le pays sélectionné (chaîne vide = conforme). */
const phoneError = (raw: string, countryValue: string = 'Congo'): string =>
  phoneErrorFor(raw, countryValue);

/**
 * Compresser une photo vendeur en dataURL léger (≤ ~30 Ko) : les photos partent dans
 * profile_details (JSON) à l'inscription, aucun processus de téléversement n'est prévu.
 */
const compressImage = (file: File): Promise<{ name: string; dataUrl: string }> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 640;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) { reject(new Error('canvas')); return; }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({ name: file.name, dataUrl: canvas.toDataURL('image/jpeg', 0.66) });
      };
      img.onerror = () => reject(new Error('image'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(file);
  });

/* ---------- Composant principal ---------- */

type StepName = 'pick' | 'identity' | 'activity' | 'recap' | 'otp' | 'done';

export function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  // Profil demandé depuis l'accueil : verrouillé et repris à l'identique depuis l'URL.
  const requestedProfile = useMemo(
    () => new URLSearchParams(location.search).get('profile') ?? '',
    [location.search],
  );
  // Retour demandé après inscription (parcours « Contacter ce prestataire ») : le client
  // reprend sa demande avec le prestataire sélectionné, au lieu d'atterrir dans son espace.
  const redirectTo = useMemo(() => {
    const value = new URLSearchParams(location.search).get('redirect') ?? '';
    return value.startsWith('/') && !value.startsWith('//') ? value : '';
  }, [location.search]);
  const [accountType, setAccountType] = useState(requestedProfile);

  const [step, setStep] = useState<StepName>(requestedProfile && PROFILE_LABELS[requestedProfile] ? 'identity' : 'pick');
  // Session ouverte dès l'inscription : l'absence de code reçu ne bloque plus l'accès à l'espace.
  const [sessionReady, setSessionReady] = useState(false);
  const stepLabels = STEP_LABELS[accountType] ?? STEP_LABELS.individual;

  /* --- étape identité (commun) --- */
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [gender, setGender] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [fonction, setFonction] = useState('');
  // Nationalité : recalculée à partir du pays (majuscule initiale, Changement de pays →
  // nouvelle nationalité — 03/11). Renseignée librement si l'utilisateur veut corriger.
  const [nationalityTouched, setNationalityTouched] = useState(false);
  const [nationality, setNationality] = useState(nationalityFor('Congo'));
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [address, setAddress] = useState('');
  const [profilePhoto, setProfilePhoto] = useState<{ name: string; dataUrl: string } | null>(null);
  const profilePhotoInputRef = useRef<HTMLInputElement>(null);

  // Ouverture du formulaire : ramener EN HAUT de la page (jamais en bas du formulaire).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  /* --- étape activité --- */
  const [businessName, setBusinessName] = useState(''); // entreprise (rationale: étape 2)
  const [companyCreationDate, setCompanyCreationDate] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [companyContact, setCompanyContact] = useState('');
  const [companyEmail, setCompanyEmail] = useState('');
  const [companyJustificatifs, setCompanyJustificatifs] = useState<File[]>([]);
  const [companyZone, setCompanyZone] = useState('');
  const [country, setCountry] = useState('Congo');
  // Pays pré-sélectionné : tant que l'utilisateur ne l'a pas choisi lui-même, il ne
  // doit pas apparaître dans le récapitulatif (correction : pas de valeur par défaut).
  const [countryTouched, setCountryTouched] = useState(false);
  const [city, setCity] = useState('');
  const [workMode, setWorkMode] = useState('distance');
  const [zones, setZones] = useState<string[]>([]);
  const [wholeCity, setWholeCity] = useState(false);

  // Prestataire : secteur du catalogue + sous-catégories MULTIPLES (+ déclarations libres).
  const [sectors, setSectors] = useState<CatalogNode[]>([]);

  const [sectorId, setSectorId] = useState('');
  const [sectorOther, setSectorOther] = useState('');
  const [subsectorIds, setSubsectorIds] = useState<number[]>([]);
  const [extraSubsectors, setExtraSubsectors] = useState<string[]>([]);
  const [subDraft, setSubDraft] = useState('');
  const [services, setServices] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [availability, setAvailability] = useState<'fulltime' | 'parttime' | 'on_demandé'>('on_demandé');
  const [interventionCountry, setInterventionCountry] = useState('Congo');

  // Vendeur : types de produits en chips + jusqu'à 2 photos illustratives.
  const [productTypes, setProductTypes] = useState<string[]>([]);
  const [productPhotos, setProductPhotos] = useState<{ name: string; dataUrl: string }[]>([]);
  const photoInputRef = useRef<HTMLInputElement>(null);

  /* --- récapitulatif + OTP --- */
  const [acceptConditions, setAcceptConditions] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [answers, setAnswers] = useState<Record<string, boolean | undefined>>({});
  const [showLegalViewer, setShowLegalViewer] = useState<'conditions' | 'confidentialite' | 'mentions' | null>(null);
  const [showVerificationInfo, setShowVerificationInfo] = useState(false);
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const isIndividual = accountType === 'individual';
  const isProvider = accountType === 'provider';
  const isCompany = accountType === 'company';
  const isVendeur = accountType === 'vendeur';

  const sector = useMemo(
    () => sectors.find((s) => String(s.id) === sectorId) ?? null,
    [sectors, sectorId],
  );
  const subsectorChoices = useMemo(
    () => sector?.children.filter((c) => c.status === 'active') ?? [],
    [sector],
  );

  // Catalogue des secteurs (§7) : prestataire ET entreprise (le renseignent, 30/10).
  useEffect(() => {
    if (accountType !== 'provider' && accountType !== 'company') return;
    let cancelled = false;
    catalogApi.sectors()
      .then((nodes) => { if (!cancelled) setSectors(nodes); })
      .catch(() => { if (!cancelled) setSectors([]); });
    return () => { cancelled = true; };
  }, [accountType]);

  // Changement de profil par l'URL (accésus → verrouillé) : on repart à l'étape 1.
  useEffect(() => {
    setAccountType(requestedProfile);
    setStep(requestedProfile && PROFILE_LABELS[requestedProfile] ? 'identity' : 'pick');
    window.scrollTo(0, 0);
  }, [requestedProfile]);

  /* --- validation --- */
  const confirmPasswordOk = password.length >= 10 && /[A-Z]/.test(password) && /[0-9]/.test(password);
  const calculateAge = (dob: string): number => {
    if (!dob) return 0;
    const birth = new Date(dob);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age;
  };

  /* Âge minimum : 18 ans révolus exigés (formulaire + serveur) — une date renseignée
     est TOUJOURS contrôlée, quel que soit le profil, y compris pour le client. */

  const checkIdentity = (): boolean => {
    const next: Record<string, string> = {};
    if (lastName.trim().length < 2) next.lastName = 'Indiquez votre nom (2 caractères minimum, lettres uniquement)';
    if (firstName.trim().length < 2) next.firstName = 'Indiquez votre prénom (2 caractères minimum, lettres uniquement)';
    // Identification : numéro de téléphone OU adresse e-mail (ou les deux) pour les
    // clients (particulier, entreprise) et le vendeur ; le prestataire reste tenu
    // de fournir un numéro de téléphone.
    const hasPhone = phone.trim() !== '';
    const hasEmail = email.trim() !== '';
    if (isProvider) {
      if (!hasPhone) next.phone = 'Le numéro de téléphone est obligatoire';
      else {
        const pErr = phoneError(phone, country);
        if (pErr) next.phone = pErr;
      }
      if (hasEmail && !EMAIL_RE.test(email.trim())) next.email = 'Adresse e-mail invalide';
    } else {
      if (!hasPhone && !hasEmail) {
        next.phone = 'Le numéro de téléphone ou l’adresse e-mail est obligatoire';
      } else {
        if (hasPhone) {
          const pErr = phoneError(phone, country);
          if (pErr) next.phone = pErr;
        }
        if (hasEmail && !EMAIL_RE.test(email.trim())) next.email = 'Adresse e-mail invalide';
      }
    }
    if (!confirmPasswordOk) next.password = 'Au moins 10 caractères, avec une majuscule et un chiffre';
    if (address.trim().length < 3) next.address = 'Indiquez votre adresse complète';
    if (!gender) next.gender = isCompany ? 'Le sexe du représentant est obligatoire' : 'Le sexe est obligatoire';
    if (!isIndividual) {
      if (!birthDate) {
        next.birthDate = isCompany
          ? 'La date de naissance du représentant est obligatoire'
          : 'La date de naissance est obligatoire';
      } else if (!isBirthDateAccepted(birthDate)) {
        // Règle du 03/11 : 18 ans révolus — en 2026, les naissances 2009 → 2026 sont refusées.
        next.birthDate = 'La date de naissance doit indiquer un âge minimum de 18 ans';
      }
    }
    if (isCompany && fonction.trim().length < 2) next.fonction = 'La fonction dans l\u2019entreprise est obligatoire';
    if (nationality.trim().length < 2) next.nationality = 'La nationalité est obligatoire';
    if (isProvider && !profilePhoto) next.photo = 'La photo de profil est obligatoire';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  /* Étape 2 (Activité / Boutique / Entreprise) : contrôles réutilisés par « Suivant » ET par
     l'envoi final — l'utilisateur peut désormais cliquer librement sur les étapes 1 / 2 / 3. */
  const checkActivity = (): boolean => {
    const next: Record<string, string> = {};
    if (isCompany && businessName.trim().length < 2) next.businessName = 'La raison sociale est requise pour un compte entreprise';
    // Entreprise : secteur d'activité OBLIGATOIRE et contact principal en numéro valable (03/11).
    if (isCompany && !sectorId) next.sectorId = "Le secteur d'activité est obligatoire pour un compte entreprise";
    if (isCompany && companyContact.trim() === '') next.companyContact = 'Le contact principal (téléphone) est obligatoire';
    else if (isCompany && phoneError(companyContact, country) !== '') next.companyContact = phoneError(companyContact, country);
    if (isProvider && city === '') next.city = 'Choisissez la ville de votre activité';
    if (isProvider && services.trim().length < 10) next.services = 'Décrivez vos services (10 caractères minimum)';
    if (isProvider && sectorId === '') next.sectorId = "Choisissez un secteur d'activité (ou « Autre (à préciser) »)";
    if (isProvider && sectorId === 'autre' && sectorOther.trim().length < 3) next.sectorOther = 'Précisez votre secteur (3 caractères minimum)';
    if (isVendeur && productTypes.length === 0) next.productTypes = 'Choisissez au moins un type de produits';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  /* --- corps d'inscription --- */
  const buildRegisterBody = (): Record<string, unknown> => {
    const body: Record<string, unknown> = {
      accountType,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim() ? email.trim().toLowerCase() : undefined,
      phone: phone.trim() ? normalizePhoneDigits(phone, country) : undefined,
      country,
      password,
      address: address.trim(),
    };
    if (isProvider) {
      body.city = city || undefined;
      body.zone = wholeCity
        ? `Toute la ville (${city || '—'})`
        : zones.length ? zones.join(', ') : undefined;
      body.providerProfile = {
        services: services.trim(),
        sectorId: sectorId && sectorId !== 'autre' ? Number(sectorId) : undefined,
        subsectorIds: subsectorIds.length ? subsectorIds : undefined,
        extraSubsectors: extraSubsectors.length ? extraSubsectors : undefined,
      };
      body.profileDetails = {
        gender,
        birthDate,
        nationality,
        profilePhoto: profilePhoto?.dataUrl,
        experienceYears: experienceYears ? Number(experienceYears) : undefined,
        availability,
        country,
        city: city || undefined,
        zones: wholeCity ? [] : zones,
        wholeCity: wholeCity ? city || undefined : undefined,
        workMode: workMode || undefined,
        sectorOther: sectorId === 'autre' ? sectorOther.trim() : undefined,
      };
    } else if (isCompany) {
      body.businessName = businessName.trim();
      body.city = city || undefined;
      body.zone = companyZone.trim() || undefined;
      body.profileDetails = {
        gender,
        birthDate,
        nationality,
        country,
        city: city || undefined,
        zones: companyZone.trim() ? [companyZone.trim()] : undefined,
        workMode: workMode || undefined,
        companySectorId: sectorId && sectorId !== 'autre' ? Number(sectorId) : undefined,
        companyServices: services.trim() || undefined,
        companyCreationDate,
        companyAddress,
        companyContact,
        companyEmail,
        fonction: fonction.trim() || undefined,
      };
    } else if (isVendeur) {
      body.profileDetails = {
        productCategories: productTypes,
        productPhotos: productPhotos.map((p) => ({ name: p.name, dataUrl: p.dataUrl })),
        profilePhoto: profilePhoto?.dataUrl,
        gender,
        birthDate,
        nationality,
        country,
      };
    } else {
      body.profileDetails = { gender, nationality, country };
    }
    return body;
  };

  const submitRegistration = async () => {
    setError('');
    // Étape 1 (identité) : tous les champs obligatoires doivent être renseignés
    // avant toute tentative d'inscription, quel que soit le profil.
    if (!checkIdentity()) {
      setStep('identity');
      return;
    }
    // Étape 2 (activité) : contrôlée même si l'utilisateur est allé directement au récapitulatif.
    if (!isIndividual && !checkActivity()) {
      setStep('activity');
      return;
    }
    const nextErrors: Record<string, string> = {};
    // 3 questions de contrôle (30/10 : bloquent l'envoi).
    // Identification : téléphone OU e-mail (ou les deux) pour clients/vendeur ;
    // téléphone obligatoire pour le prestataire.
    const hasPhone = phone.trim() !== '';
    const hasEmail = email.trim() !== '';
    if (isProvider) {
      if (!hasPhone) nextErrors.phone = 'Le numéro de téléphone est obligatoire.';
      else if (phoneError(phone, country) !== '') nextErrors.phone = phoneError(phone, country);
      if (hasEmail && !EMAIL_RE.test(email.trim())) nextErrors.email = 'Adresse e-mail invalide.';
    } else if (!hasPhone && !hasEmail) {
      nextErrors.phone = 'Le numéro de téléphone ou l’adresse e-mail est obligatoire.';
    } else {
      if (hasPhone && phoneError(phone, country) !== '') nextErrors.phone = phoneError(phone, country);
      if (hasEmail && !EMAIL_RE.test(email.trim())) nextErrors.email = 'Adresse e-mail invalide.';
    }
    // Âge : 18 ans révolus exigés pour les profils concernés (entreprise, prestataire,
    // vendeur). Le client particulier ne renseigne plus de date de naissance.
    if (!isIndividual) {
      if (!birthDate) {
        nextErrors.birthDate = 'La date de naissance est requise (étape 1) — 18 ans minimum.';
      } else if (!isBirthDateAccepted(birthDate)) {
        nextErrors.birthDate = 'La date de naissance doit indiquer un âge minimum de 18 ans (2009 → 2026 refusées en 2026).';
      }
    }
    if (isCompany && fonction.trim().length < 2) {
      nextErrors.fonction = 'La fonction dans l\u2019entreprise est obligatoire.';
    }
    if (answers.exactInfo !== true) nextErrors.exactInfo = 'Répondez « Oui » ou « Non » — votre inscription exige une réponse.';
    if (answers.platformConditions !== true) nextErrors.platformConditions = 'Répondez « Oui » ou « Non » — le règlement impose une réponse.';
    if (answers.dataVerification !== true) nextErrors.dataVerification = 'Répondez « Oui » ou « Non » pour l\u2019usage de vos données.';
    // Consentement légal + documents consultés avant l'envoi.
    if (!acceptConditions || !acceptPrivacy) {
      nextErrors.legal = 'Vous devez accepter les Conditions d\u2019utilisation et la Politique de confidentialité (document(s) consultable(s) plus haut).';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      // Téléphone ou date de naissance manquant(s) : retour à l'étape 1 pour afficher
      // l'erreur sous le champ concerné.
      if (nextErrors.phone || nextErrors.birthDate || nextErrors.fonction) {
        setStep('identity');
        if (step !== 'identity') setError(nextErrors.phone ?? nextErrors.birthDate ?? nextErrors.fonction ?? '');
      }
      return;
    }

    setBusy(true);
    try {
      await authApi.register(buildRegisterBody());
      // Compte créé directement : ouverture de session et redirection vers l'interface
      // personnelle correspondante (particulier / prestataire / entreprise).
      // Ouverture de session robuste : on retente la connexion au cas où le compte
      // vient d'être activé (propagation) pour garantir l'accès direct à l'interface.
      let loggedIn = false;
      for (let attempt = 0; attempt < 3 && !loggedIn; attempt += 1) {
        try {
          await login((email.trim() ? email.trim().toLowerCase() : phone.trim()), password);
          loggedIn = true;
        } catch {
          if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        }
      }
      if (loggedIn) {
        setSessionReady(true);
        if (redirectTo) { navigate(redirectTo, { replace: true }); return; }
        if (isCompany) navigate('/espace-entreprise/tableau-de-bord');
        else if (isVendeur) navigate('/vendeur');
        else if (isProvider) navigate('/dashboard');
        else navigate('/espace-client/tableau-de-bord');
        return;
      }
      navigate('/login');
      return;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Inscription impossible — vérifiez vos informations.');
    } finally {
      setBusy(false);
    }
  };

  /* Vérification OTP puis, pour les profils particulier/prestataire/vendeur, ouverture de
     session avec les identifiants saisis (30/10). L'entreprise passe en examen manuel. */
  const verifyAndContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await authApi.verifyOtp((email.trim() ? email.trim().toLowerCase() : phone.trim()), otp.trim(), 'email_verify');
      if (isCompany) {
        setStep('done');
        return;
      }
      try {
        await login(email.trim().toLowerCase(), password);
        navigate('/dashboard');
      } catch {
        navigate('/login');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Code invalide ou expiré.');
    } finally {
      setBusy(false);
    }
  };

  /* --- navigation --- */
  const goToNextStep = () => {
    setErrors({});
    if (step === 'identity') {
      if (!checkIdentity()) return;
      // Client particulier : Identité → Récapitulatif (« Activité » supprimée au 30/10).
      setStep(isIndividual ? 'recap' : 'activity');
      return;
    }
    if (step === 'activity') {
      if (checkActivity()) setStep('recap');
    }
  };

  /* --- récapitulatif : UNIQUEMENT les informations réellement saisies (correction 02/11).
     Identité dans l'ordre imposé : Nom → Prénom(s) → Téléphone → E-mail → Date de naissance
     (âge) ; aucun champ non renseigné ni valeur par défaut (« Mode d'intervention » et
     « Disponibilité » supprimés). --- */
  const recapRows = useMemo(() => {
    const rows: Array<[string, React.ReactNode]> = [];
    const passwordHidden = password.replace(/./g, '•'); // « mot de passe masqué » (30/10)
    // Identité : ORDRE IMPOSÉ (02/11) — 1 Nom → 2 Prénom(s) → 3 Numéro de téléphone →
    // 4 Adresse e-mail → 5 Date de naissance suivie de l'âge. Uniquement les champs
    // RENSEIGNÉS par l'utilisateur : aucune valeur par défaut n'est affichée.
    if (lastName.trim()) rows.push(['Nom', lastName.trim()]);
    if (firstName.trim()) rows.push(['Prénom(s)', firstName.trim()]);
    const prefix = countryFormatForPhone(country).prefix;
    const phoneDigits = normalizePhoneDigits(phone, country);
    if (phoneDigits) {
      rows.push(['Numéro de téléphone', `${prefix} ${phoneDigits.replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4')}`.trim()]);
    }
    if (email.trim()) rows.push(['Adresse e-mail', email.trim()]);
    if (!isIndividual && birthDate) rows.push(['Date de naissance', `${birthDate} (${calculateAge(birthDate)} ans)`]);
    if (isCompany && fonction.trim()) rows.push(['Fonction dans l\u2019entreprise', fonction.trim()]);
    // Compléments de l'identité : présents dans le formulaire ET renseignés uniquement.
    if (gender) rows.push(['Sexe', gender === 'M' ? 'Masculin' : gender === 'F' ? 'Féminin' : '']);
    if (nationalityTouched && nationality.trim()) rows.push(['Nationalité', nationality.trim()]);
    if (profilePhoto) rows.push(['Photo de profil', `Oui — ${profilePhoto.name}`]);
    if (address.trim()) rows.push(['Adresse', address.trim()]);
    if (password) rows.push(['Mot de passe', passwordHidden.slice(0, 10)]);
    // Pays / Ville : affichés uniquement pour les profils qui disposent du champ.
    if (!isVendeur && countryTouched) {
      rows.push(['Pays', COUNTRIES.find((c) => c.value === country)?.label ?? country]);
    }
    if (!isVendeur && city) rows.push(['Ville', city]);
    if (isProvider) {
      const zoneLabel = zones.length
        ? zones.join(', ')
        : wholeCity && city ? `Toute la ville (${city})` : '';
      if (zoneLabel) rows.push(['Zones d\u2019intervention', zoneLabel]);
      if (experienceYears) rows.push(['Années d\u2019expérience', experienceYears]);
      if (services.trim()) rows.push(['Services proposés', services.trim()]);
      const providerSector = sectorId === 'autre' ? sectorOther : sector?.name ?? '';
      if (providerSector) rows.push(["Secteur d'activité", providerSector]);
      if (subsectorIds.length) {
        rows.push(['Sous-catégories', subsectorIds.map((id) => sector?.children.find((c) => String(c.id) === String(id))?.name ?? `#${id}`).join(', ')]);
      }
      if (extraSubsectors.length) rows.push(['Sous-catégories (libres)', extraSubsectors.join(', ')]);
    }
    if (isCompany) {
      if (businessName.trim()) rows.push(['Raison sociale', businessName.trim()]);
      if (companyCreationDate) rows.push(['Date de création de l\u2019entreprise', companyCreationDate]);
      if (companyContact.trim()) rows.push(['Contact principal', companyContact.trim()]);
      if (companyEmail.trim()) rows.push(['E-mail professionnel', companyEmail.trim()]);
      if (companyAddress.trim()) rows.push(['Adresse du siège social', companyAddress.trim()]);
      if (sectorId === 'autre' && sectorOther.trim()) rows.push(["Secteur d'activité", sectorOther.trim()]);
      else if (sector?.name) rows.push(["Secteur d'activité", sector.name]);
      if (services.trim()) rows.push(['Activité (services)', services.trim()]);
    }
    if (isVendeur) {
      if (productTypes.length) rows.push(['Types de produits', productTypes.join(', ')]);
      if (productPhotos.length) {
        rows.push(['Photos', (
          <span style={{ display: 'inline-flex', gap: 8 }}>
            {productPhotos.map((p) => (
              <img key={p.name} src={p.dataUrl} alt={p.name}
                style={{ width: 46, height: 46, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--ab-line)' }} />
            ))}
          </span>
        )]);
      }
    }
    return rows; // le mot de passe reste masqué (30/10)
  }, [accountType, lastName, firstName, businessName, phone, email, password, address, country, countryTouched, city, gender, birthDate, nationality, nationalityTouched, profilePhoto, zones, wholeCity, experienceYears, services, sectorId, sectorOther, sector, subsectorIds, extraSubsectors, companyZone, companyCreationDate, companyAddress, companyContact, companyEmail, productTypes, productPhotos, isIndividual, isProvider, isCompany, isVendeur]);

  /* --- Écrans --- */
  if (step === 'otp') {
    return (
      <div className="auth-page">
        <form className="auth-card" onSubmit={(e) => { void verifyAndContinue(e); }}>
          <h1>Vérification de votre e-mail</h1>
          <p className="auth-card__lead">
            {busy
              ? 'Vérification en cours…'
              : sessionReady
                ? 'Votre compte est créé et votre session est ouverte. Saisissez le code reçu par e-mail, ou accédez directement à votre espace.'
                : 'Un code à 6 chiffres vient de vous être envoyé par e-mail.'}
          </p>
          {error ? <Alert kind="error">{error}</Alert> : null}
          <label className="field">
            <span>Code reçu *</span>
            <input
              id="otp-code"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              required
              inputMode="numeric"
              placeholder="Code à 6 chiffres"
              maxLength={6}
              autoComplete="one-time-code"
            />
          </label>
          <div className="auth-actions auth-actions--center">
            <Button type="submit" className="auth-btn--next" disabled={busy || otp.trim().length < 6}>
              {busy ? 'Vérification…' : 'Vérifier et me connecter'}
            </Button>
            {sessionReady ? (
              <Button type="button" variant="secondary" className="auth-btn--next" disabled={busy} onClick={() => navigate('/dashboard')}>
                Accéder à mon espace
              </Button>
            ) : null}
          </div>
        </form>
      </div>
    );
  }

  if (step === 'done') {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Demande enregistrée ✓</h1>
          <p className="auth-card__lead">
            Demande soumise à examen, retour après vérification (30/10 pour les entreprises).
          </p>
          <div className="auth-actions auth-actions--center">
            <Button type="button" variant="primary" className="auth-btn--next" onClick={() => navigate('/login')}>
              Aller à la connexion
            </Button>
          </div>
        </div>
      </div>
    );
  }

  /* --- Sélecteur de profil (pas de ?profile= dans l'URL) --- */
  if (step === 'pick') {
    return (
      <div className="auth-page">
        <div className="auth-card auth-card--register auth-card--wide">
          <h1>Créer un compte</h1>
          {error ? <Alert kind="error">{error}</Alert> : null}
          <fieldset className="type-cards" role="group" aria-label="Choix du type de compte">
            <legend>Type de compte</legend>
            {Object.entries(PROFILE_LABELS).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`type-card ${accountType === value ? 'type-card--active' : ''}`}
                onClick={() => {
                  setAccountType(value);
                  setStep('identity');
                  setErrors({});
                  setError('');
                }}
              >
                <span className="type-card__label">{label}</span>
              </button>
            ))}
          </fieldset>
          <p className="auth-card__footer"><Link to="/login">J'ai déjà un compte</Link></p>
        </div>
      </div>
    );
  }

  // Barre d'étapes : les étapes 1 / 2 / 3 sont DIRECTEMENT cliquables, dans les DEUX sens,
  // sans perte des informations déjà saisies (tout est conservé dans l'état du formulaire).
  const stepNumber = step === 'recap' ? stepLabels.length : step === 'activity' ? 2 : 1;

  return (
    <div className="auth-page">
      <form className="auth-card auth-card--register auth-card--wide" onSubmit={(e) => e.preventDefault()}>
        {/* Barre d'étapes numérotée, cliquable (29/10), bloquée par la validation. */}
        <ol className="step-bar">
          {stepLabels.map((label, index) => {
            const num = index + 1;
            const isActive = num === stepNumber;
            const isDone = num < stepNumber;
            const targetStep =
              num === 1 ? 'identity'
                : num === 2 ? (isIndividual ? 'recap' : 'activity')
                : 'recap';
            return (
              <li key={label} className={`step-bar__item${isActive ? ' is-active' : ''}${isDone ? ' is-done' : ''}`}>
                <button
                  type="button"
                  className="step-bar__btn"
                  aria-current={isActive ? 'step' : undefined as undefined}
                  onClick={() => setStep(targetStep)}
                >
                  <span className="step-bar__num">{num}</span>
                  <span className="step-bar__label">{label}</span>
                </button>
              </li>
            );
          })}
        </ol>

        {error && step !== 'recap' ? <Alert kind="error">{error}</Alert> : null}

        {/* ---------- Étape 1 : Identité (commun à tous les profils) ---------- */}
        {step === 'identity' && (
          <div className="identity-pane">
            <h1>Créer un compte</h1>

            {/* Pays : SÉLECTIONNÉ DANS L'ÉTAPE 1 pour tous les profils — il pilote le
                format du téléphone (indicatif, nombre de chiffres, préfixes) et la
                nationalité automatique. */}
            <label className="field">
              <span>Pays *</span>
              <select
                name="country"
                value={country}
                onChange={(e) => {
                  const newCountry = e.target.value;
                  setCountry(newCountry);
                  setCountryTouched(true);
                  // Nationalité recalculée automatiquement à partir du nouveau pays.
                  setNationalityTouched(false);
                  setNationality(nationalityFor(newCountry));
                  // La ville dépend du pays : toute ville hors du nouveau pays est effacée.
                  if (!(citiesFor(newCountry)).includes(city)) setCity('');
                }}
              >
                {COUNTRIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </label>

            {/* Nom avant prénom (29/10), normalisation à la saisie. */}
            <div className="auth-row">
              <label className="field">
                <span>Nom *</span>
                <input name="lastName" placeholder="Ibara" value={lastName} onChange={(e) => setLastName(normalizeLastName(e.target.value))} required minLength={2} autoComplete="family-name" />
              </label>
              <label className="field">
                <span>Prénom *</span>
                <input name="firstName" placeholder="Jordanie" value={firstName} onChange={(e) => setFirstName(capitalizeFirst(e.target.value))} required minLength={2} autoComplete="given-name" />
              </label>
            </div>

            {/* Téléphone et e-mail : les DEUX champs sont toujours proposés (correction). */}
            {isCompany ? (
              <div className="auth-row">
                <label className="field">
                  <span>Numéro de téléphone *</span>
                  <span className="phone-wrap">
                    <span className="phone-prefix" aria-hidden="true">
                      {countryFormatForPhone(country).prefix}
                    </span>
                    <input
                      name="phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/[^\d+\s]/g, ''))}
                      autoComplete="tel"
                      aria-invalid={phoneError(phone, country) || errors.phone ? true : undefined}
                      placeholder={countryFormatForPhone(country).placeholder}
                    />
                  </span>
                </label>
                <label className="field">
                  <span>Fonction dans l'entreprise *</span>
                  <input
                    name="fonction"
                    value={fonction}
                    onChange={(e) => setFonction(e.target.value)}
                    required
                    aria-invalid={errors.fonction ? true : undefined}
                    placeholder="Ex. : comptable, directeur…"
                  />
                  {errors.fonction ? <small className="field__error">{errors.fonction}</small> : null}
                </label>
              </div>
            ) : (
              <label className="field">
                <span>Numéro de téléphone *</span>
                <span className="phone-wrap">
                  <span className="phone-prefix" aria-hidden="true">
                    {countryFormatForPhone(country).prefix}
                  </span>
                  <input
                    name="phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/[^\d+\s]/g, ''))}
                    autoComplete="tel"
                    aria-invalid={phoneError(phone, country) || errors.phone ? true : undefined}
                    placeholder={countryFormatForPhone(country).placeholder}
                  />
                </span>
              </label>
            )}
            {phoneError(phone, country) || errors.phone ? <small className="field__error">{phoneError(phone, country) || errors.phone}</small> : null}

            <label className="field">
              <span>E-mail *</span>
              <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" aria-invalid={errors.email ? true : undefined} placeholder="exemple@email.com" />
            </label>
            {errors.email ? <small className="field__error">{errors.email}</small> : null}

            {/* Sexe + date de naissance : affichés pour TOUS les profils, exigés pour le
                prestataire et l'entreprise, et toujours contrôlés à 18 ans dès qu'ils sont
                renseignés (la date maximale acceptée est calculée automatiquement). */}
            <div className="auth-row">
              <label className="field">
                <span>Sexe *</span>
                <select value={gender} onChange={(e) => setGender(e.target.value)} required>
                  <option value="">Choisir...</option>
                  <option value="M">Masculin</option>
                  <option value="F">Féminin</option>
                </select>
              </label>
              {!isIndividual ? (
                <label className="field">
                  <span>Date de naissance *</span>
                  <input
                    type="date"
                    name="birthDate"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    max={latestAllowedBirthDate()}
                    aria-invalid={errors.birthDate || (birthDate !== '' && !isBirthDateAccepted(birthDate)) ? true : undefined}
                    required
                  />
                </label>
              ) : null}
            </div>
            {birthDate && !isBirthDateAccepted(birthDate) ? (
              <small className="field__error">
                Vous devez avoir au moins 18 ans pour créer un compte (date refusée).
              </small>
            ) : null}

            {/* Nationalité : proposée automatiquement selon le pays choisi (majuscule
                initiale) et mise à jour à chaque changement de pays. */}
            <label className="field">
              <span>Nationalité *</span>
              <input
                name="nationality"
                value={nationality}
                onChange={(e) => {
                  setNationalityTouched(true);
                  setNationality(e.target.value);
                }}
                required
                readOnly={!nationalityTouched}
                title={nationalityTouched ? 'Modifiable' : 'Remplie automatiquement selon le pays'}
              />
            </label>
            {!nationalityTouched ? (
              <small className="field__help">Remplie automatiquement selon le pays sélectionné.</small>
            ) : null}

            {isProvider && (
              <>
                <fieldset className="zone-box">
                  <legend>Photo de profil obligatoire</legend>
                  <input
                    ref={profilePhotoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      e.target.value = '';
                      const result = await compressImage(file).catch(() => null);
                      if (result) setProfilePhoto(result);
                    }}
                  />
                  <div className="product-photo-box">
                    {profilePhoto ? (
                      <span className="photo-thumb">
                        <img src={profilePhoto.dataUrl} alt={profilePhoto.name} />
                        <button type="button" aria-label="Retirer la photo" onClick={() => setProfilePhoto(null)}>×</button>
                      </span>
                    ) : null}
                    {!profilePhoto && (
                      <button type="button" className="photo-add" onClick={() => profilePhotoInputRef.current?.click()}>
                        + Ajouter une photo
                      </button>
                    )}
                  </div>
                  {errors.photo ? <small className="field__error">{errors.photo}</small> : null}
                </fieldset>
              </>
            )}
            {isVendeur && (
              <fieldset className="zone-box">
                <legend>Photo de profil (facultative)</legend>
                <input
                  ref={profilePhotoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    e.target.value = '';
                    const result = await compressImage(file).catch(() => null);
                    if (result) setProfilePhoto(result);
                  }}
                />
                <div className="product-photo-box">
                  {profilePhoto ? (
                    <span className="photo-thumb">
                      <img src={profilePhoto.dataUrl} alt={profilePhoto.name} />
                      <button type="button" aria-label="Retirer la photo" onClick={() => setProfilePhoto(null)}>×</button>
                    </span>
                  ) : null}
                  {!profilePhoto && (
                    <button type="button" className="photo-add" onClick={() => profilePhotoInputRef.current?.click()}>
                      + Ajouter une photo
                    </button>
                  )}
                </div>
              </fieldset>
            )}

            <label className="field">
              <span>Adresse physique *</span>
              <input name="address" value={address} onChange={(e) => setAddress(e.target.value)} required aria-invalid={errors.address ? true : undefined} placeholder="12, avenue de la Paix, Talangaï" />
            </label>                {errors.address ? <small className="field__error">{errors.address}</small> : null}

                <label className="field">
              <span>Mot de passe *</span>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  aria-invalid={errors.password ? true : undefined}
                  autoComplete="new-password"
                  placeholder="Au moins 10 caractères, majuscule + chiffre"
                  style={{ paddingRight: 40, width: '100%' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 0, cursor: 'pointer', color: 'var(--cp-text-muted, #666)', padding: 4 }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {password.length > 0 && !confirmPasswordOk ? (
                <small className="field__error">{errors.password ?? 'Au moins 10 caractères, avec une majuscule et un chiffre'}</small>
              ) : null}
            </label>

          </div>
        )}

        {/* ---------- Étape 2 : Activité / Boutique / Entreprise ---------- */}
        {step === 'activity' && (
          <div className="activity-pane">
            <h1>{isIndividual ? '' : isProvider ? 'Votre activité' : isCompany ? 'Votre entreprise' : 'Votre boutique'}</h1>

            {isCompany && (
              <>
                <label className="field">
                  <span>Nom de l'entreprise (raison sociale) *</span>
                  <input
                    name="businessName"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    required
                    aria-invalid={errors.businessName ? true : undefined}
                    minLength={2}
                    maxLength={160}
                    placeholder="Ex. : BTP Congo SARL"
                  />
                </label>
                {errors.businessName ? <small className="field__error">{errors.businessName}</small> : null}
                <div className="auth-row">
                  <label className="field">
                    <span>Date de création de l'entreprise *</span>
                    <input type="date" value={companyCreationDate} onChange={(e) => setCompanyCreationDate(e.target.value)} required />
                  </label>
                  <label className="field">
                    <span>Contact principal (téléphone) *</span>
                    <span className="phone-wrap">
                      <span className="phone-prefix" aria-hidden="true">
                        {countryFormatForPhone(country).prefix}
                      </span>
                      <input
                        name="companyContact"
                        value={companyContact}
                        onChange={(e) => setCompanyContact(e.target.value.replace(/[^\d+\s]/g, ''))}
                        required
                        aria-invalid={errors.companyContact || phoneError(companyContact, country) ? true : undefined}
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="06 980 64 68"
                      />
                    </span>
                  </label>
                </div>
                {phoneError(companyContact, country) ? (
                  <small className="field__error">{phoneError(companyContact, country)}</small>
                ) : errors.companyContact ? (
                  <small className="field__error">{errors.companyContact}</small>
                ) : null}
                <label className="field">
                  <span>E-mail professionnel *</span>
                  <input type="email" value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} required placeholder="Exemple : contact@entreprise.cg" />
                </label>
                <label className="field">
                  <span>Adresse du siège social *</span>
                  <input value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} required placeholder="Exemple : 25 avenue de la Paix, Brazzaville" />
                </label>
                {/* Champs « RCCM » et « NIU » supprimés (02/11) : non prévus par le
                    document de spécifications « Réajustement et amélioration ». */}
              </>
            )}

            {/* Localisation : le PAYS est choisi à l'étape « Identité » (il pilote le
                téléphone et la nationalité) — ici, la VILLE dépend du pays sélectionné :
                toute ville hors du pays choisi est effacée automatiquement. */}
            {(isProvider || isCompany) && (
              <>
                <label className="field">
                  <span>Ville * — {COUNTRIES.find((c) => c.value === country)?.label ?? country}</span>
                  <select value={city} onChange={(e) => setCity(e.target.value)} aria-invalid={errors.city ? true : undefined}>
                    <option value="">Choisir une ville</option>
                    {citiesFor(country).map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                {errors.city ? <small className="field__error">{errors.city}</small> : null}
              </>
            )}

            {isProvider && (
              <>
                {/* « Type de prestataire » supprimé (01/11) : le mode d'intervention
                    (Freelance / À distance / Chez le client) suffit. */}
                <label className="field">
                  <span>Années d'expérience *</span>
                  <input type="number" min="0" value={experienceYears} onChange={(e) => setExperienceYears(e.target.value)} />
                </label>
                <label className="field">
                  <span>Disponibilité *</span>
                  <select value={availability} onChange={(e) => setAvailability(e.target.value as any)}>
                    <option value="fulltime">Temps plein</option>
                    <option value="parttime">Temps partiel</option>
                    <option value="on_demandé">Selon les missions</option>
                  </select>
                </label>
                <fieldset className="zone-box">
                  <legend>Zones d'intervention</legend>
                  <div className="zone-options">
                    {(CITY_ZONES[city] ?? []).map((z) => (
                      <label key={z} className={`zone-check${zones.includes(z) ? ' zone-check--on' : ''}`}>
                        <input
                          type="checkbox"
                          checked={zones.includes(z)}
                          onChange={() => {
                            setZones(zones.includes(z) ? zones.filter((x) => x !== z) : [...zones, z]);
                            setWholeCity(false);
                          }}
                        />
                        {z}
                      </label>
                    ))}
                    <label className="zone-check zone-check--whole">
                      <input type="checkbox" checked={wholeCity} onChange={(e) => { setWholeCity(e.target.checked); if (e.target.checked) setZones([]); }} />
                      Toute la ville
                    </label>
                  </div>
                  {(CITY_ZONES[city] ?? []).length === 0 ? (
                    <p className="zone-empty">Choisissez d'abord une ville pour voir les quartiers proposés.</p>
                  ) : null}
                </fieldset>

                <fieldset className="mode-box">
                  <legend>Mode d'intervention</legend>
                  <div className="mode-options">
                    {WORK_MODES.map((m) => (
                      <label key={m.value} className="mode-card">
                        <input type="radio" name="workMode" value={m.value} checked={workMode === m.value} onChange={() => setWorkMode(m.value)} />
                        <span><b>{m.label}</b><br /><small>{m.hint}</small></span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                {/* Secteur : catalogue RÉEL + option libre « Autre ». */}
                <label className="field">
                  <span>Secteur d'activité *</span>
                  <select value={sectorId} aria-invalid={errors.sectorId ? true : undefined} onChange={(e) => { setSectorId(e.target.value); setSubsectorIds([]); }}>
                    <option value="">Choisir un secteur</option>
                    {sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    <option value="autre">Autre (à préciser)</option>
                  </select>
                </label>
                {errors.sectorId ? <small className="field__error">{errors.sectorId}</small> : null}

                {sectorId === 'autre' ? (
                  <label className="field">
                    <span>Votre secteur précisé *</span>
                    <input value={sectorOther} onChange={(e) => setSectorOther(e.target.value)} aria-invalid={errors.sectorOther ? true : undefined} placeholder="Ex. : nettoyage de bureaux, soudure, dressage de perruques…" />
                  </label>
                ) : null}
                {errors.sectorOther ? <small className="field__error">{errors.sectorOther}</small> : null}

                {/* Sous-catégories du secteur : chips (suggestions cliquables + ajout libre). */}
                {subsectorChoices.length > 0 && (
                  <div className="sub-suggest">
                    {subsectorChoices.filter((c) => !subsectorIds.includes(c.id)).map((c) => (
                      <button type="button" key={c.id} onClick={() => setSubsectorIds([...subsectorIds, c.id])}>
                        + {c.name}
                      </button>
                    ))}
                  </div>
                )}
                {subsectorIds.length > 0 || extraSubsectors.length > 0 ? (
                  <div className="sub-chips">
                    {subsectorIds.map((id) => (
                      <span key={`s${id}`} className="sub-chip">
                        {sector?.children.find((c) => id === c.id)?.name ?? `#${id}`}
                        <button type="button" className="sub-chip__remove" onClick={() => setSubsectorIds(subsectorIds.filter((x) => x !== id))}>×</button>
                      </span>
                    ))}
                    {extraSubsectors.map((s) => (
                      <span key={`x${s}`} className="sub-chip">
                        {s}
                        <button type="button" className="sub-chip__remove" onClick={() => setExtraSubsectors(extraSubsectors.filter((x) => x !== s))}>×</button>
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="sub-add">
                  <input
                    value={subDraft}
                    onChange={(e) => setSubDraft(e.target.value)}
                    placeholder="Autre sous-catégorie (déclaration libre)"
                    maxLength={60}
                  />
                  <button type="button" disabled={subDraft.trim().length < 2}
                    onClick={() => { const s = subDraft.trim(); if (s && !extraSubsectors.includes(s)) { setExtraSubsectors([...extraSubsectors, s]); setSubDraft(''); } }}>
                    + Ajouter une sous-catégorie
                  </button>
                </div>
              </>
            )}

            {isCompany && (
              <>
                {/* « Zone d'intervention » SUPPRIMÉ du formulaire entreprise (demande
                    du 03/11) ; le secteur d'activité devient OBLIGATOIRE. */}
                <label className="field">
                  <span>Secteur d'activité *</span>
                  <select value={sectorId} aria-invalid={errors.sectorId ? true : undefined} onChange={(e) => { setSectorId(e.target.value); setSubsectorIds([]); }}>
                    <option value="">Choisir un secteur</option>
                    {sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                {errors.sectorId ? <small className="field__error">{errors.sectorId}</small> : null}
              </>
            )}

            {/* Services / activité : obligatoire pour prestataire, facultatif pour entreprise. */}
            {isProvider || isCompany ? (
              <label className="field">
                <span>{isProvider ? 'Services proposés *' : "Activité de l'entreprise (facultatif)"}</span>
                <textarea
                  name="services"
                  value={services}
                  onChange={(e) => setServices(e.target.value)}
                  aria-invalid={errors.services ? true : undefined}
                  rows={3}
                  required={isProvider}
                  maxLength={1000}
                  placeholder={isProvider
                    ? 'Ex. : installation électrique, dépannage, posée de luminaire, devis gratuit'
                    : 'Ex. : distribution de matériaux, gestion de projets BTP…'}
                />
              </label>
            ) : null}
            {errors.services ? <small className="field__error">{errors.services}</small> : null}
            {isVendeur && (
              <>
                <fieldset className="zone-box">
                  <legend>Types de produits proposés</legend>
                  <div className="sub-suggest">
                    {PRODUCT_TYPES.map((t) => !productTypes.includes(t) && (
                      <button type="button" key={t} onClick={() => setProductTypes([...productTypes, t])}>+ {t}</button>
                    ))}
                  </div>
                  {productTypes.length > 0 && (
                    <div className="sub-chips">
                      {productTypes.map((t) => (
                        <span key={t} className="sub-chip">
                          {t}
                          <button type="button" className="sub-chip__remove"
                            onClick={() => setProductTypes(productTypes.filter((x) => x !== t))}>×</button>
                        </span>
                      ))}
                    </div>
                  )}
                  {errors.productTypes ? <small className="field__error">{errors.productTypes}</small> : null}
                </fieldset>

                <fieldset className="zone-box">
                  <legend>Photos des produits (6 maximum)</legend>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={async (e) => {
                      const files = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      const room = 6 - productPhotos.length;
                      if (room <= 0) return;
                      const next = await Promise.all(files.slice(0, room).map((f) => compressImage(f).catch(() => null)));
                      const valid = next.filter(Boolean) as { name: string; dataUrl: string }[];
                      setProductPhotos([...productPhotos, ...valid]);
                    }}
                  />
                  <div className="product-photo-box">
                    {productPhotos.map((p) => (
                      <span key={p.name} className="photo-thumb">
                        <img src={p.dataUrl} alt={p.name} />
                        <button type="button" aria-label={`Retirer ${p.name}`} onClick={() => setProductPhotos(productPhotos.filter((x) => x.name !== p.name))}>×</button>
                      </span>
                    ))}
                    {productPhotos.length < 6 && (
                      <button type="button" className="photo-add" onClick={() => photoInputRef.current?.click()}>
                        + Ajouter une photo
                      </button>
                    )}
                  </div>
                </fieldset>
              </>
            )}
          </div>
        )}

        {/* ---------- Étape 3 : Récapitulatif + 3 questions + consentement ---------- */}
        {step === 'recap' && (
          <div className="recap-pane">
            <h1>Récapitulatif</h1>

            <dl className="recap-list">
              {recapRows.map(([label, value]) => (
                value ? (
                  <div key={String(label)} className="recap-list__row">
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ) : null
              ))}
            </dl>

            {/* 3 questions de confirmation EXACTES (01/11), Oui / Non en cases à cocher,
                chacune accompagnée de son lien juridique (fenêtre dédiée, « X » → récapitulatif). */}
            <div className="questions-grid">
              {[
                { key: 'exactInfo', label: 'Confirmez-vous que vos informations sont exactes ?', doc: 'mentions' as const, docLabel: 'Mentions légales' },
                { key: 'platformConditions', label: 'Acceptez-vous les conditions d\u2019utilisation de la plateforme ?', doc: 'conditions' as const, docLabel: "Conditions d'utilisation" },
                { key: 'dataVerification', label: 'Autorisez-vous la vérification de vos données ?', doc: 'confidentialite' as const, docLabel: 'Confidentialité' },
              ].map((q) => (
                <div key={q.key} className="question">
                  <label className="question__label">
                    {q.label}
                    <button type="button" className="linklike" onClick={() => setShowLegalViewer(q.doc)}>
                      {q.docLabel}
                    </button>
                  </label>
                  {/* Cases à cocher Oui / Non sous chaque question (modèle 01/11). */}
                  <div className="question__choices">
                    <label className={`choice${answers[q.key] === true ? ' is-active' : ''}`}>
                      <input
                        type="checkbox"
                        checked={answers[q.key] === true}
                        onChange={() => setAnswers({ ...answers, [q.key]: answers[q.key] === true ? undefined : true })}
                      />
                      Oui
                    </label>
                    <label className={`choice${answers[q.key] === false ? ' is-active' : ''}`}>
                      <input
                        type="checkbox"
                        checked={answers[q.key] === false}
                        onChange={() => setAnswers({ ...answers, [q.key]: answers[q.key] === false ? undefined : false })}
                      />
                      Non
                    </label>
                  </div>
                  {answers[q.key] === false ? (
                    <small className="field__error">Cette réponse empêche l'envoi : corrigez vos informations ou contactez le support.</small>
                  ) : errors[q.key] ? <small className="field__error">{errors[q.key]}</small> : null}
                </div>
              ))}
            </div>

            {/* Consentement légal : documents consultables depuis le formulaire (§5.1). */}              <div className="legal-consent">
              <div className="legal-consent__docs">
                <span>Consulter avant de poursuivre (sans perte de votre saisie) :</span>
                <button type="button" className="linklike" onClick={() => setShowLegalViewer('conditions')}>Conditions</button>
                <button type="button" className="linklike" onClick={() => setShowLegalViewer('confidentialite')}>Confidentialité</button>
                <button type="button" className="linklike" onClick={() => setShowLegalViewer('mentions')}>Mentions légales</button>
                <button type="button" className="linklike" onClick={() => setShowVerificationInfo(true)}>Vérification des données</button>
              </div>
              <div className="legal-consent__checks">
                <label>
                  <input type="checkbox" checked={acceptConditions} onChange={(e) => setAcceptConditions(e.target.checked)} />
                  J'ai consulté les <b>Conditions</b> et je les accepte
                </label>
                <label>
                  <input type="checkbox" checked={acceptPrivacy} onChange={(e) => setAcceptPrivacy(e.target.checked)} />
                  J'ai consulté la <b>Politique de confidentialité</b> et je l'accepte
                </label>
              </div>
            </div>
            {errors.legal ? <small className="field__error">{errors.legal}</small> : null}

            {isCompany && (
              <p className="auth-card__help">Demande soumise à examen, retour après vérification.</p>
            )}

            {/* Bouton final : « Créer un compte » (particulier/prestataire/vendeur), « Envoyer » (entreprise, 30/10). */}
            <div className="auth-actions">
              <Button type="button" variant="secondary" className="auth-btn--cancel" onClick={() => { navigate('/#rejoindre', { replace: true }); window.setTimeout(() => document.getElementById('rejoindre')?.scrollIntoView({ behavior: 'auto', block: 'start' }), 140); }}>
                Annuler
              </Button>
              <Button type="button" variant="secondary" className="auth-btn--prev" onClick={() => setStep(isIndividual ? 'identity' : 'activity')}>
                Précédent
              </Button>
              <Button type="button" variant="primary" className="auth-btn--next" disabled={busy || answers.exactInfo !== true || answers.platformConditions !== true || answers.dataVerification !== true || !acceptConditions || !acceptPrivacy} onClick={() => { void submitRegistration(); }}>
                {busy ? 'Envoi…' : isCompany ? 'Envoyer' : 'Créer un compte'}
              </Button>
            </div>
          </div>
        )}

        {/* ---------- Barre d'actions étapes 1 et 2 ---------- */}
        {step !== 'recap' ? (
          <div className="auth-actions">
            {/* « Annuler » ramène immédiatement à la section « Rejoignez-nous » de la présentation. */}
            <Button type="button" variant="secondary" className="auth-btn--cancel"
              onClick={() => { navigate('/#rejoindre', { replace: true }); window.setTimeout(() => document.getElementById('rejoindre')?.scrollIntoView({ behavior: 'auto', block: 'start' }), 140); }}>
              Annuler
            </Button>
            {/* « Précédent » : retour à l'étape antérieure, données conservées.
                Absent à l'étape 1 (identité) conformément à la consigne d'inscription. */}
            {step !== 'identity' ? (
              <Button
                type="button"
                variant="secondary"
                className="auth-btn--prev"
                onClick={() => setStep('identity')}
              >
                Précédent
              </Button>
            ) : null}
            <Button type="button" variant="primary" className="auth-btn--next" onClick={goToNextStep} disabled={step === 'activity' ? (isCompany ? !businessName.trim() || !sectorId || phoneError(companyContact, country) !== '' : isProvider ? !(city && services.trim().length >= 10 && sectorId) : isVendeur ? productTypes.length === 0 : false) : false}>
              Suivant
            </Button>
          </div>
        ) : null}
      </form>

      {/* Documents juridiques consultés DANS le formulaire : fermeture par le « X »
          (seul bouton de la fenêtre) → retour DIRECT à l'étape « Récapitulatif »,
          avec toutes les informations saisies conservées (02/11). */}
      <LegalViewer
        open={showVerificationInfo || showLegalViewer !== null}
        doc={showVerificationInfo ? 'mentions-legales' : showLegalViewer === 'mentions' ? 'mentions-legales' : showLegalViewer}
        onClose={() => { setShowLegalViewer(null); setShowVerificationInfo(false); setStep('recap'); }}
      />
    </div>
  );
}
