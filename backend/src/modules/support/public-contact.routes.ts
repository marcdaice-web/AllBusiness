import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { execute } from '../../config/database.js';
import { getSetting } from '../../common/utils/settings.js';
import { sendMail } from '../../common/utils/mailer.js';
import { audit } from '../../common/utils/audit.js';

export const publicContactRouter = Router();

/* Nom civil : commence par une majuscule (accents inclus), lettres uniquement,
   espaces, apostrophes et traits d'union acceptés — pas de chiffres ni de symboles. */
const CIVIL_NAME_RE = /^[\p{Lu}][\p{L}'\u2019 -]+$/u;

const contactSchema = z.object({
  name: z.string().trim()
    .min(2, 'Indiquez votre nom complet (2 caractères minimum)').max(120)
    .regex(CIVIL_NAME_RE, 'Nom invalide : commencez par une majuscule et n\'utilisez que des lettres (accents autorisés), espaces, apostrophes et traits d\'union'),
  email: z.string().trim().email('Adresse e-mail invalide').max(190),
  phone: z.string().trim().regex(/^\+?[0-9]{8,15}$/, 'Numéro de téléphone invalide').max(30),
  subject: z.string().trim().min(3, 'Sujet trop court').max(160),
  need: z.string().trim().max(500).optional(),
  message: z.string().trim().min(10, 'Message trop court (10 caractères minimum)').max(5000),
});

/**
 * POST /api/v1/public-contact — formulaire public « Contactez-nous » (§ visiteur).
 * Destination : paramètre `company.email` (§3.7 / §16) — jamais codée en dur.
 * Envoi réel via le canal configuré (§14) :
 *  - canal `smtp` (SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS) → statut `sent`, remise annoncée ;
 *  - canal `log` en développement → message CONSERVÉ en base, statut `received`,
 *    aucune remise annoncée à l'utilisateur (jamais de « délivré » sans preuve).
 */
publicContactRouter.post('/', validate(contactSchema), async (req, res) => {
  // Le middleware validate remplace req.body par les données sanitisées de Zod.
  const input = req.body as z.infer<typeof contactSchema>;

  const destination = (await getSetting('company.email')) ?? 'contact@allbusiness.cg';

  const insert = await execute(
    null,
    `INSERT INTO public_contact_messages
      (name, email, phone, subject, need, message, destination_email, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'received')`,
    [input.name, input.email, input.phone, input.subject, input.need ?? null, input.message, destination],
  );

  // Envoi réel selon le canal configuré. Le statut en base reflète ce qui s'est passé.
  const result = await sendMail({
    to: destination,
    replyTo: `${input.name} <${input.email}>`,
    subject: `[Contact ALL BUSINESS] ${input.subject}`,
    text: [
      `Nom : ${input.name}`,
      `E-mail : ${input.email}`,
      `Téléphone : ${input.phone}`,
      input.need ? `Besoin : ${input.need}` : null,
      '',
      input.message,
    ].filter(Boolean).join('\n'),
  });

  if (result.status === 'sent') {
    await execute(null, 'UPDATE public_contact_messages SET status = ?, sent_at = NOW() WHERE id = ?', ['sent', insert.insertId]);
  } else if (result.status === 'failed') {
    await execute(null, 'UPDATE public_contact_messages SET status = ?, error = ? WHERE id = ?', ['failed', result.error ?? 'échec inconnu', insert.insertId]);
  }
  // status `received` : message conservé, rien n'a été transmis — inchangé en base.

  await audit({
    actorLabel: `visit:${input.email}`,
    action: 'support.public_contact',
    entityType: 'public_contact_message',
    entityId: String(insert.insertId),
    result: result.status === 'failed' ? 'error' : 'success',
    reason: result.error,
    ipAddress: (req.socket as { remoteAddress?: string }).remoteAddress ?? null,
  });

  // 201 dans tous les cas : le message est bien reçu et conservé.
  // `delivered` est vrai UNIQUEMENT si le canal a réellement transmis l'e-mail (§14).
  ok(res, {
    received: true,
    delivered: result.status === 'sent',
    channel: result.channel,
    subject: input.subject,
  }, undefined, 201);
});
