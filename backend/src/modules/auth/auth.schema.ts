import { z } from 'zod';

const phone = z
  .string()
  .regex(/^\+?[0-9]{8,15}$/, 'Numéro de téléphone invalide');

const email = z.string().email('Adresse e-mail invalide').max(190);

const password = z
  .string()
  .min(10, 'Le mot de passe doit contenir au moins 10 caractères')
  .max(128)
  .regex(/[A-Z]/, 'Une majuscule requise')
  .regex(/[0-9]/, 'Un chiffre requis');

export const registerSchema = z
  .object({
    accountType: z.enum(['individual', 'company', 'provider', 'third_party']),
    firstName: z.string().trim().min(2).max(100).optional(),
    lastName: z.string().trim().min(2).max(100).optional(),
    businessName: z.string().trim().min(2).max(160).optional(),
    email: email.optional(),
    phone: phone.optional(),
    password,
  })
  .refine((v) => Boolean(v.email || v.phone), {
    message: 'Un e-mail ou un numéro de téléphone est requis',
  })
  .refine((v) => v.accountType !== 'company' || Boolean(v.businessName), {
    message: 'Le nom de l entreprise est requis pour un compte entreprise',
  });

export const loginSchema = z.object({
  identifier: z.string().min(3).max(190),
  password: z.string().min(1).max(128),
});

export const verifyOtpSchema = z.object({
  identifier: z.string().min(3).max(190),
  code: z.string().regex(/^[0-9]{4,8}$/),
  purpose: z.enum(['phone_verify', 'email_verify', 'password_reset']),
});

export const forgotPasswordSchema = z.object({
  identifier: z.string().min(3).max(190),
});

export const resetPasswordSchema = z.object({
  identifier: z.string().min(3).max(190),
  code: z.string().regex(/^[0-9]{4,8}$/),
  password,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
