import crypto from 'node:crypto';
import { env } from '../../config/env.js';

/** Code OTP numérique court (4 à 8 chiffres selon configuration). */
export function randomCode(length = 6): string {
  const max = 10 ** length;
  // crypto.randomInt est uniformément distribué (pas de Math.random côté sécurité).
  return String(crypto.randomInt(0, max)).padStart(length, '0');
}

/** Hash salé (secret serveur) pour comparaison — le code en clair n'est jamais stocké. */
export async function cryptoHash(value: string): Promise<string> {
  return crypto
    .createHash('sha256')
    .update(`${value}:${env.JWT_SECRET}`)
    .digest('hex');
}
