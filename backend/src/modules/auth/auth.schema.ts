import { z } from 'zod';
import {
  DEFAULT_COUNTRY,
  getCountry,
  isBirthDateAccepted,
  normalizePhoneFor,
  phoneErrorFor,
} from '@shared/geo/index.js';

const email = z.string().email('Adresse e-mail invale.').max(190);

/**
 * Normalisation d'un numéro congolais SAISI LIBREMENT : espaces, points, tirets et
 * indicatif pays (+242 / 00242) sont retirés avant validation. Le contrôle reste strict
 * côté serveur : EXACTEMENT 9 chiffres commençant par 05 ou 06.
 */
export function normalizePhone(raw: string): string {
  let digits = raw.trim().replace(/\D/g, '');
  if (digits.startsWith('00242')) digits = digits.slice(5);
  if (digits.length > 9 && digits.startsWith('242')) digits = digits.slice(3);
  return digits;
}

/** Un identifiant de connexion est une ADRESSE E-MAIL ou un NUMÉRO DE TÉLÉPHONE. */
export function normalizeIdentifier(raw: string): string {
  const value = raw.trim();
  return value.includes('@') ? value.toLowerCase() : normalizePhone(value);
}

/**
 * Téléphone : le nombre de chiffres et les préfixes admis DÉPENDENT DU PAYS choisi
 * (Congo 9 chiffres 04/05/06, RDC 9-10, Gabon 8, Cameroun 9, RCA 8 — voir
 * `shared/src/geo`). Le champ reste donc souple ici et le contrôle par pays est fait
 * dans le `superRefine` du schéma d'inscription, où le pays est connu.
 */
const phone = z.preprocess(
  (v) => (typeof v === 'string' ? v.replace(/\D/g, '') : v),
  z.string().trim().regex(/^[0-9]{6,15}$/, 'Numéro de téléphone invalide (chiffres uniquement)'),
);

const password = z
  .string()
  .min(10, 'Le mot de passe doit contenir au moins 10 caractères')
  .max(128)
  .regex(/[A-Z]/, 'Une majuscule requise')
  .regex(/[0-9]/, 'Un chiffre requis');

export const registerSchema = z
  .object({
    accountType: z.enum(['individual', 'company', 'provider', 'third_party', 'vendeur']),
    firstName: z.string().trim().min(2).max(100).optional(),
    lastName: z.string().trim().min(2).max(100).optional(),
    businessName: z.string().trim().min(2).max(160).optional(),
    email: email.optional(),
    phone: phone.optional(),
    /** Localisation (§5.1) : adresse physique, ville et zone/quartier du compte. */
    address: z.string().trim().min(3).max(255).optional(),
    /** Pays choisi au formulaire — pilote la nationalité, les villes et le téléphone. */
    country: z.string().trim().min(2).max(60).optional(),
    city: z.string().trim().min(2).max(80).optional(),
    zone: z.string().trim().min(2).max(120).optional(),
    /** Informations propres au profil (entreprise, prestataire, vendeur) — stockées telles quelles. */
    profileDetails: z.record(z.string(), z.unknown()).optional(),
    password,
    /** Profil professionnel à la création (§7.2) : services, secteur et sous-secteur(s).
     *  Sous-catégories MULTIPLES acceptées (demande du 30/10 — « Informatique et
     *  digitalisation » : dépannage, web, mobile, sites, application, réparation…). */
    providerProfile: z
      .object({
        services: z.string().trim().min(10, 'Décrivez vos services (10 caractères minimum)').max(1000),
        // Facultatif : l'option « Autre » permet de déclarer son secteur librement (dans les services).
        sectorId: z.number().int().positive().optional(),
        subsectorId: z.number().int().positive().optional(),
        subsectorIds: z
          .array(z.number().int().positive())
          .max(12)
          .optional(),
        /** Déclarations libres ajoutées manuellement (« + Ajouter une sous-catégorie ») —
         *  conservées telles quelles dans profile_details du compte. */
        extraSubsectors: z
          .array(z.string().trim().min(2).max(60))
          .max(8)
          .optional(),
      })
      .optional(),
  })
  .refine(
    (v) => v.accountType !== 'provider' || (v.firstName?.length ?? 0) >= 2,
    { message: 'Le prénom est obligatoire pour un prestataire' },
  )
  .refine(
    (v) => v.accountType !== 'provider' || (v.lastName?.length ?? 0) >= 2,
    { message: 'Le nom est obligatoire pour un prestataire' },
  )
  .refine(
    (v) => v.accountType !== 'provider' || Boolean(v.phone),
    { message: 'Le numéro de téléphone est obligatoire pour un prestataire' },
  )
  .refine(
    (v) => v.accountType !== 'provider' || Boolean(v.providerProfile && (v.providerProfile.sectorId || v.providerProfile.subsectorId)),
    { message: 'Le secteur d\'activité est obligatoire pour un prestataire' },
  )
  .refine((v) => Boolean(v.email || v.phone), {
    message: 'Un e-mail ou un numéro de téléphone est requis',
  })
  .refine((v) => v.accountType !== 'company' || Boolean(v.businessName), {
    message: 'Le nom de l\'entreprise est requis pour un compte entreprise',
  })
  /* ------------------------------------------------------------------
   * Contrôles par PAYS et par ÂGE (demande du 03/11) — appliqués côté serveur
   * avec exactement les mêmes règles que le formulaire (source partagée).
   *  · téléphone : format, nombre de chiffres et préfixes du pays choisi ;
   *  · date de naissance : 18 ans révolus (2009 → 2026 refusées en 2026) ;
   *  · entreprise : contact principal en numéro de téléphone + secteur obligatoire.
   * ------------------------------------------------------------------ */
  .superRefine((v, ctx) => {
    const details = (v.profileDetails ?? {}) as Record<string, unknown>;
    const countryValue =
      (typeof v.country === 'string' && v.country.trim() !== '' ? v.country.trim() : '')
      || (typeof details.country === 'string' && details.country.trim() !== '' ? String(details.country) : '')
      || DEFAULT_COUNTRY.value;
    const rule = getCountry(countryValue);

    const nationality = typeof details.nationality === 'string' ? details.nationality.trim() : '';
    if (nationality && nationality.toLowerCase() !== 'congolaise') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['profileDetails', 'nationality'],
        message: 'La nationalité doit être Congolaise',
      });
    }

    if (v.phone !== undefined && v.phone !== null && String(v.phone).trim() !== '') {
      const message = phoneErrorFor(String(v.phone), rule.value);
      if (message) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['phone'], message });
      }
    }

    const dob = details.birthDate === undefined || details.birthDate === null
      ? ''
      : String(details.birthDate).trim();
    const needsBirthDate = v.accountType === 'provider' || v.accountType === 'company';
    if (dob === '') {
      if (needsBirthDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['profileDetails', 'birthDate'],
          message: 'La date de naissance est obligatoire',
        });
      }
    } else if (!isBirthDateAccepted(dob)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['profileDetails', 'birthDate'],
        message: 'La date de naissance doit correspondre à un âge minimum de 18 ans',
      });
    }

    if (v.accountType === 'company') {
      const contact = String(details.companyContact ?? '').trim();
      if (contact === '') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['profileDetails', 'companyContact'],
          message: 'Le contact principal (numéro de téléphone) est obligatoire pour un compte entreprise',
        });
      } else {
        const message = phoneErrorFor(contact, rule.value);
        if (message) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['profileDetails', 'companyContact'],
            message: `Contact principal — ${message}`,
          });
        }
      }
      if (details.companySectorId === undefined || details.companySectorId === null || details.companySectorId === '') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['profileDetails', 'companySectorId'],
          message: 'Le secteur d\'activité est obligatoire pour un compte entreprise',
        });
      }
    }
  });

/** Connexion (§5.2) : ADRESSE E-MAIL **ou** NUMÉRO DE TÉLÉPHONE + mot de passe. */
const identifier = z
  .string()
  .trim()
  .min(3)
  .max(190)
  .refine(
    // Les identifiants de démonstration de la plateforme utilisent le domaine
    // « @allbusiness » (sans extension) : la connexion accepte donc toute adresse
    // e-mail valide, avec ou sans point dans le domaine. L'inscription reste stricte.
    (v) => /^[^\s@]+@[^\s@]+$/.test(v) || /^[0-9]{9}$/.test(normalizePhone(v)),
    'Indiquez une adresse e-mail ou un numéro de téléphone à 9 chiffres (05 ou 06)',
  );

export const loginSchema = z.object({
  identifier,
  password: z.string().min(1).max(128),
});

export const verifyOtpSchema = z.object({
  identifier: z.string().min(3).max(190),
  code: z.string().regex(/^[0-9]{4,8}$/),
  purpose: z.enum(['phone_verify', 'email_verify']),
});

/**
 * Récupération du mot de passe oublié (§5.2) : l'utilisateur renseigne son ADRESSE E-MAIL,
 * un nouveau mot de passe est généré et envoyé automatiquement par e-mail (aucune saisie
 * manuelle d'un code, aucune intervention de l'administrateur).
 */
export const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(3).max(190),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  password,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
