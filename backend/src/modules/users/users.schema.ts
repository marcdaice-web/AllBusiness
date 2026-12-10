import { z } from 'zod';

export const listUsersQuerySchema = z.object({
  role: z.string().max(50).optional(),
  /** « inactive » regroupe tous les comptes qui ne peuvent plus se connecter. */
  status: z.enum(['active', 'inactive', 'suspended', 'pending_verification']).optional(),
  /** Type de compte réel (client particulier, entreprise, vendeur, prestataire…). */
  accountType: z.enum(['individual', 'company', 'vendeur', 'provider', 'internal']).optional(),
  search: z.string().max(120).optional(),
  /** « internal » : comptes internes uniquement ; « all » : tous les comptes. */
  scope: z.enum(['internal', 'all']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createUserSchema = z.object({
  email: z.string().email().max(190),
  /** Fonction de l'acteur interne (Actionnaire, Représentant, Travailleur ou PDG). */
  fonction: z.enum(['Actionnaire', 'Représentant', 'Travailleur', 'PDG']).optional(),
  phone: z
    .string()
    .regex(/^\+?[0-9]{8,15}$/)
    .optional(),
  firstName: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100),
  /** Facultatif : sans valeur, un mot de passe provisoire est généré et envoyé. */
  password: z
    .string()
    .min(10)
    .max(128)
    .regex(/[A-Z]/)
    .regex(/[0-9]/)
    .optional(),
  roles: z.array(z.string().max(50)).min(1).max(10),
});

export const assignRolesSchema = z.object({
  roles: z.array(z.string().max(50)).min(1).max(10),
});

/**
 * Fiche utilisateur (§5.1) — le titulaire modifie ses propres informations :
 * prénom, nom, raison sociale (comptes entreprise), téléphone et préférences (thème).
 * Tous les champs sont facultatifs : on ne modifie que ce qui est envoyé.
 */
export const updateProfileSchema = z
  .object({
    firstName: z.string().trim().min(2).max(100).optional(),
    lastName: z.string().trim().min(2).max(100).optional(),
    businessName: z.string().trim().min(2).max(160).optional(),
    email: z.string().trim().email('Adresse e-mail invalide').max(190).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{8,15}$/, 'Numéro de téléphone invalide (8 à 15 chiffres, format international)')
      .optional(),
    theme: z.enum(['light', 'dark', 'system']).optional(),
    /** Localisation du compte (5.1) : adresse, ville et zone/quartier. */
    address: z.string().trim().min(3).max(255).optional(),
    city: z.string().trim().min(2).max(80).optional(),
    zone: z.string().trim().min(2).max(120).optional(),
    /** Lien Google Maps de la localisation de l'adresse (facultatif). */
    geolocation: z.string().trim().max(500).optional(),
    /** Préférences d'accessibilité (enregistrées dans profile_details). */
    accessibility: z
      .object({
        largeText: z.boolean().optional(),
        highContrast: z.boolean().optional(),
        reduceMotion: z.boolean().optional(),
        underlineLinks: z.boolean().optional(),
      })
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucune modification fournie' });

/** Changement d'adresse e-mail (§5.1/§5.2) — demande : mot de passe actuel + nouvel e-mail. */
export const emailChangeRequestSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newEmail: z.string().email('Adresse e-mail invalide').max(190),
});

/** Changement d'adresse e-mail — confirmation : le code reçu sur le nouvel e-mail. */
export const emailChangeConfirmSchema = z.object({
  code: z.string().regex(/^[0-9]{4,8}$/, 'Code invalide'),
});

export const updateStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
  reason: z.string().trim().min(3).max(500).optional(),
});

/** Suppression définitive : confirmation par le mot de passe de l'administrateur. */
export const deleteUserSchema = z.object({
  password: z.string().min(1).max(128),
});

/** Nomination d'un second administrateur (compte interne actif). */
export const nominateAdminSchema = z.object({
  reason: z.string().trim().min(3).max(500).optional(),
});

/** Transfert du rôle administrateur principal, confirmé par mot de passe. */
export const transferAdminSchema = z.object({
  password: z.string().min(1).max(128),
  reason: z.string().trim().min(3).max(500).optional(),
});

/** Réinitialisation du mot de passe par l'administrateur principal. */
export const resetUserPasswordSchema = z.object({
  password: z
    .string()
    .min(10)
    .max(128)
    .regex(/[A-Z]/)
    .regex(/[0-9]/)
    .optional(),
});
