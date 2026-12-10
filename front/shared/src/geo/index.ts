/**
 * Référentiel des pays proposés à l'inscription (§5.1) — PARTAGÉ frontend + backend.
 *
 * Le même fichier pilote :
 *  - le format, le nombre de chiffres et les préfixes ACCEPTÉS pour le téléphone,
 *    l'indicatif et le placeholder affichés côté formulaire ;
 *  - la NATIONALITÉ proposée automatiquement au choix du pays (majuscule initiale) ;
 *  - la liste des VILLES du pays ;
 *  - le contrôle d'âge minimum (18 ans) applicable à la date de naissance.
 *
 * Une seule source de vérité : le client affiche le message d'erreur, le serveur
 * applique exactement la même règle (aucun numéro invalide ne peut être enregistré).
 */

export interface CountryRule {
  /** Valeur stable enregistrée (users.profile_details.country). */
  value: string;
  /** Libellé affiché dans les listes déroulantes. */
  label: string;
  /** Indicatif international (affiché devant le champ téléphone). */
  dialCode: string;
  /** Nationalité proposée automatiquement (majuscule initiale). */
  nationality: string;
  /** Exemple national : sert de placeholder au champ téléphone. */
  example: string;
  /** Format NATIONAL attendu (chiffres seuls, indicatif retiré). */
  pattern: RegExp;
  /** Format international sans le 0 national, accepté par commodité. */
  altPattern?: RegExp;
  /** Message d'erreur explicite affiché au formulaire et renvoyé par l'API. */
  phoneError: string;
  /** Villes proposées pour ce pays. */
  cities: string[];
}

/** Âge minimum requis pour ouvrir un compte (§5.1 — demandé le 03/11). */
export const MINIMUM_AGE = 18;

export const COUNTRIES: CountryRule[] = [
  {
    value: 'Congo',
    label: 'Congo',
    dialCode: '+242',
    nationality: 'Congolaise',
    example: '06 980 64 68',
    pattern: /^0[456][0-9]{7}$/,
    altPattern: /^[456][0-9]{7}$/,
    phoneError: 'Numéro congolais invalide : exactement 9 chiffres commençant par 04, 05 ou 06 (ex. 06 980 64 68)',
    cities: [
      'Brazzaville', 'Pointe-Noire', 'Dolisie', 'Nkayi', 'Owando', 'Madingou', 'Gamboma',
      'Impfondo', 'Sibiti', 'Kinkala', 'Oyo', 'Mossendjo', 'Ouesso', 'Loango',
    ],
  },
  {
    value: 'RDC',
    label: 'République démocratique du Congo (RDC)',
    dialCode: '+243',
    nationality: 'Congolaise RDC',
    example: '09 99 99 99 99',
    // 10 chiffres (0 + opérateur + numéro) ou ancien format à 9 chiffres.
    pattern: /^0[1589][0-9]{8}$|^0[0-9]{8}$/,
    altPattern: /^[1589][0-9]{8}$/,
    phoneError: 'Numéro de la RDC invalide : 9 ou 10 chiffres (ex. 09 99 99 99 99)',
    cities: [
      'Kinshasa', 'Lubumbashi', 'Mbuji-Mayi', 'Kananga', 'Kisangani', 'Bukavu', 'Goma',
      'Matadi', 'Bunia', 'Tshikapa',
    ],
  },
  {
    value: 'Gabon',
    label: 'Gabon',
    dialCode: '+241',
    nationality: 'Gabonaise',
    example: '06 12 34 56',
    pattern: /^0[0-9]{7}$/,
    altPattern: /^[0-9]{7}$/,
    phoneError: 'Numéro gabonais invalide : exactement 8 chiffres (ex. 06 12 34 56)',
    cities: [
      'Libreville', 'Port-Gentil', 'Franceville', 'Oyem', 'Moanda', 'Lambaréné', 'Mouila',
      'Tchibanga', 'Koulamoutou', 'Makokou',
    ],
  },
  {
    value: 'Cameroun',
    label: 'Cameroun',
    dialCode: '+237',
    nationality: 'Camerounaise',
    example: '6 99 99 99 99',
    pattern: /^[67][0-9]{8}$/,
    phoneError: 'Numéro camerounais invalide : exactement 9 chiffres commençant par 6 ou 7 (ex. 6 99 99 99 99)',
    cities: [
      'Yaoundé', 'Douala', 'Garoua', 'Bamenda', 'Bafoussam', 'Maroua', 'Ngaoundéré',
      'Bertoua', 'Buea', 'Limbé',
    ],
  },
  {
    value: 'RCA',
    label: 'République centrafricaine',
    dialCode: '+236',
    nationality: 'Centrafricaine',
    example: '70 12 34 56',
    pattern: /^7[0-9]{7}$/,
    phoneError: 'Numéro centrafricain invalide : exactement 8 chiffres commençant par 7 (ex. 70 12 34 56)',
    cities: [
      'Bangui', 'Bimbo', 'Berbérati', 'Carnot', 'Bambari', 'Bossangoa', 'Bria', 'Nola',
    ],
  },
];

/** Pays par défaut de la plateforme (Congo-Brazzaville). */
export const DEFAULT_COUNTRY = COUNTRIES[0]!;

/** Récupère une règle de pays — repli silencieux sur le Congo pour toute valeur inconnue. */
export function getCountry(value?: string | null): CountryRule {
  if (!value) return DEFAULT_COUNTRY;
  return COUNTRIES.find((c) => c.value === value) ?? DEFAULT_COUNTRY;
}

/** Indicatif international affiché devant le champ téléphone (ex. « +242 »). */
export function dialCodeFor(value?: string | null): string {
  return getCountry(value).dialCode;
}

/** Placeholder dynamique du champ téléphone (mis à jour dès que le pays change). */
export function phoneExampleFor(value?: string | null): string {
  return getCountry(value).example;
}

/** Nationalité correspondant au pays — MAJUSCULE initiale, mise à jour avec le pays. */
export function nationalityFor(value?: string | null): string {
  return getCountry(value).nationality;
}

/** Villes du pays sélectionné (la ville choisie hors du nouveau pays est à effacer). */
export function citiesFor(value?: string | null): string[] {
  return getCountry(value).cities;
}

/** Un nombre de chiffres est-il valide pour ce pays (format national OU international) ? */
export function isValidPhoneDigits(digits: string, rule: CountryRule): boolean {
  if (!digits) return false;
  if (rule.pattern.test(digits)) return true;
  return rule.altPattern ? rule.altPattern.test(digits) : false;
}

/**
 * Normalise une saisie libre : espaces, points, tirets, « + », « 00 » et l'indicatif
 * du pays sont retirés — ON GARDE le format NATIONAL valide trouvé (06 980 64 68 reste
 * 069806468, +24269806468 devient lui aussi 069806468 après contrôle du format).
 */
export function normalizePhoneFor(raw: unknown, countryValue?: string | null): string {
  const rule = getCountry(countryValue);
  const base = String(raw ?? '').replace(/\D/g, '');
  if (!base) return '';
  const dial = rule.dialCode.replace('+', '');

  const variants = [base];
  if (dial && base.startsWith('00' + dial)) variants.push(base.slice(2 + dial.length));
  else if (dial && base.startsWith(dial)) variants.push(base.slice(dial.length));

  const valid = variants.find((v) => isValidPhoneDigits(v, rule));
  if (valid !== undefined) return valid;
  // Rien de valide : on renvoie la variante sans indicatif pour un message d'erreur clair.
  return variants.length > 1 ? variants[1]! : base;
}

/**
 * Message d'erreur du téléphone pour un pays donné (chaîne vide = numéro conforme).
 * Un champ VIDE n'est pas signalé ici : l'obligation est traitée par l'appelant.
 */
export function phoneErrorFor(raw: unknown, countryValue?: string | null): string {
  const text = String(raw ?? '').trim();
  if (text === '') return '';
  const rule = getCountry(countryValue);
  return isValidPhoneDigits(normalizePhoneFor(text, rule.value), rule) ? '' : rule.phoneError;
}

/* ------------------------------------------------------------------ *
 * Date de naissance — 18 ans révolus exigés (formulaire ET serveur).
 * ------------------------------------------------------------------ */

/** Âge exact en années (calendaire) à la date du jour. */
export function ageFromBirthDate(dob: string, today: Date = new Date()): number {
  if (!dob) return 0;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return 0;
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) age -= 1;
  return age;
}

/** Date maximale acceptée pour la naissance : le jour où l'on a exactement 18 ans. */
export function latestAllowedBirthDate(today: Date = new Date()): string {
  const d = new Date(today.getFullYear() - MINIMUM_AGE, today.getMonth(), today.getDate());
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * Une date de naissance est-elle recevable ? Vide = faux (obligatoire côté serveur) ;
 * sinon : date valide, non future et au moins 18 ans (2009 → 2026 refusées en 2026).
 */
export function isBirthDateAccepted(dob: unknown, today: Date = new Date()): boolean {
  const value = String(dob ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const birth = new Date(value);
  if (Number.isNaN(birth.getTime())) return false;
  if (birth.getTime() > today.getTime()) return false;
  return ageFromBirthDate(value, today) >= MINIMUM_AGE;
}
