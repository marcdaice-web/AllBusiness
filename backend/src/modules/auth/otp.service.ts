import { cryptoHash, randomCode } from './otp-helpers.js';
import { execute, queryOne, type PoolConnection } from '../../config/database.js';
import { env } from '../../config/env.js';
import { notify } from '../../common/utils/notifications.js';
import { getNumber } from '../../common/utils/settings.js';

/**
 * Service OTP (§5.1, §19.1) : codes hachés, expiration configurable,
 * tentatives limitées, réutilisation impossible.
 *
 * Canal SMS/e-mail : AUCUN fournisseur réel n'est branché dans cette version —
 * le canal « log » journalise le code côté serveur uniquement (dev/test).
 * Le canal est à configurer avant toute mise en production (décisions-log).
 */
export async function issueOtp(
  userId: number,
  purpose: 'phone_verify' | 'email_verify' | 'password_reset',
  channelOverride?: 'sms' | 'email' | 'log',
): Promise<void> {
  const expiryMinutes = await getNumber('otp.expiry_minutes', 10);
  const channel =
    channelOverride ??
    (purpose === 'password_reset' ? (env.OTP_CHANNEL as 'sms' | 'email' | 'log') : env.OTP_CHANNEL);

  const code = randomCode();
  const codeHash = await cryptoHash(code);

  // Un seul code actif par finalité : l'ancien est invalidé.
  await execute(
    null,
    'UPDATE otp_codes SET consumed_at = NOW() WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL',
    [userId, purpose],
  );
  await execute(
    null,
    `INSERT INTO otp_codes (user_id, purpose, channel, code_hash, expires_at)
     VALUES (?, ?, ?, ?, NOW() + INTERVAL ? MINUTE)`,
    [userId, purpose, channel, codeHash, expiryMinutes],
  );

  // Le code n'apparaît que dans le journal serveur du canal « log » (dev).
  await notify({
    userId,
    event: `otp.${purpose}`,
    title: 'Code de vérification',
    body: `Votre code valable ${expiryMinutes} minutes : ${code}`,
    channel: channel === 'log' ? 'log' : channel,
  });
}

export interface OtpCheck {
  ok: boolean;
  reason?: string;
}

export async function consumeOtp(
  userId: number,
  purpose: string,
  code: string,
): Promise<OtpCheck> {
  const row = await queryOne<{
    id: number;
    code_hash: string;
    attempts: number;
    expires_at: Date;
    consumed_at: Date | null;
  }>(
    `SELECT id, code_hash, attempts, expires_at, consumed_at
     FROM otp_codes
     WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL
     ORDER BY id DESC LIMIT 1`,
    [userId, purpose],
  );
  if (!row) return { ok: false, reason: 'Aucun code en attente' };
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return { ok: false, reason: 'Code expiré' };
  }
  if (row.attempts >= 5) {
    return { ok: false, reason: 'Trop de tentatives, demandez un nouveau code' };
  }

  const ok = await timingSafeEquals(await cryptoHash(code), row.code_hash);
  if (!ok) {
    await execute(null, 'UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?', [row.id]);
    return { ok: false, reason: 'Code incorrect' };
  }

  await execute(null, 'UPDATE otp_codes SET consumed_at = NOW() WHERE id = ?', [row.id]);
  return { ok: true };
}

async function timingSafeEquals(a: string, b: string): Promise<boolean> {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
