import { queryOne } from '../../config/database.js';

/**
 * Éligibilité aux missions (§7.3, règle R1) : compte actif + profil actif +
 * KYC prestataire validé. Contrôlée côté backend AVANT affectation et AVANT
 * acceptation — la sécurité ne repose jamais sur l'interface (§3.4).
 */
export interface Eligibility {
  eligible: boolean;
  reasons: string[];
}

export async function checkProviderEligibility(providerUserId: number): Promise<Eligibility> {
  const reasons: string[] = [];

  const user = await queryOne<{ status: string }>('SELECT status FROM users WHERE id = ?', [
    providerUserId,
  ]);
  if (!user) return { eligible: false, reasons: ['Compte prestataire introuvable'] };
  if (user.status !== 'active') reasons.push('Le compte prestataire n est pas actif');

  const profile = await queryOne<{ status: string }>(
    'SELECT status FROM provider_profiles WHERE user_id = ?',
    [providerUserId],
  );
  if (!profile) reasons.push('Profil prestataire absent');
  else if (profile.status !== 'active') reasons.push('Profil prestataire suspendu');

  const kyc = await queryOne<{ status: string }>(
    `SELECT status FROM kyc_cases
     WHERE user_id = ? AND case_type = 'provider'
     ORDER BY id DESC LIMIT 1`,
    [providerUserId],
  );
  if (!kyc || kyc.status !== 'approved') reasons.push('Dossier KYC prestataire non validé');

  return { eligible: reasons.length === 0, reasons };
}
