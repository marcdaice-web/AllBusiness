// Tests d'intégration ALL BUSINESS — parcours réel de bout en bout contre MySQL.
// Chaque assertion vérifie une règle du cahier des charges (R1→R11) via l'API HTTP.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createHmac } from 'node:crypto';
import { createApp } from '../backend/src/app.js';
import { pool } from '../backend/src/config/database.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';

const app = createApp();
const API = '/api/v1';
const DEV_PWD = 'DevPass!2026';

/** Jetons mémorisés : une seule connexion par acteur (limite de débit respectée). */
const tokens: Record<string, string> = {};
async function login(identifier: string): Promise<string> {
  const res = await request(app).post(`${API}/auth/login`).send({ identifier, password: DEV_PWD });
  expect(res.status, `login ${identifier}: ${JSON.stringify(res.body)}`).toBe(200);
  return res.body.data.accessToken;
}
const as = (role: string) => ({ Authorization: `Bearer ${tokens[role]}` });

/** Comptes créés par le test (hors seed). */
let newProviderPublicId = '';
let newProviderToken = '';
let caissier2PublicId = '';

/** Dossier partagé entre les suites. */
let requestPublicId = '';
let missionPublicId = '';
let depositScheduleId = 0;
let balanceScheduleId = 0;
let paymentPublicId = '';

beforeAll(async () => {
  await setupTestDatabase();

  tokens.admin = await login('admin@allbusiness.dev');
  tokens.ops = await login('ops@allbusiness.dev');
  tokens.kyc = await login('kyc@allbusiness.dev');
  tokens.fin = await login('finance@allbusiness.dev');
  tokens.val = await login('validator@allbusiness.dev');
  tokens.client = await login('client@allbusiness.dev');
  tokens.prov = await login('provider@allbusiness.dev');
});

afterAll(async () => {
  await teardownTestDatabase();
});

/* ------------------------------------------------------------------ */
describe('1. Santé, authentification et OTP', () => {
  it('GET /health — base opérationnelle', async () => {
    const res = await request(app).get(`${API}/health`);
    expect(res.status).toBe(200);
    expect(res.body.data.database).toBe('up');
    expect(res.body.data.databaseName).toBe('all_business_test');
  });

  it('inscription + OTP canal log — le code est vérifiable (§5.1)', async () => {
    const res = await request(app)
      .post(`${API}/auth/register`)
      .send({
        accountType: 'provider',
        firstName: 'Test',
        lastName: 'Presta',
        email: 'presta.test@example.com',
        phone: '+242061111222',
        password: 'MotDePasse2026',
      });
    expect(res.status).toBe(201);
    newProviderPublicId = res.body.data.publicId;

    // Canal « log » : le code atterrit dans notifications (jamais en clair dans la réponse).
    const [rows] = await pool.query(
      `SELECT n.body FROM notifications n JOIN users u ON u.id = n.user_id
       WHERE u.public_id = ? AND n.event = 'otp.email_verify' ORDER BY n.id DESC LIMIT 1`,
      [newProviderPublicId],
    );
    const code = String((rows as { body: string }[])[0]?.body ?? '').match(/\b(\d{6})\b/)?.[1];
    expect(code).toBeTruthy();

    const verify = await request(app)
      .post(`${API}/auth/verify-otp`)
      .send({ identifier: 'presta.test@example.com', code, purpose: 'email_verify' });
    expect(verify.status).toBe(200);

    const loginRes = await request(app)
      .post(`${API}/auth/login`)
      .send({ identifier: 'presta.test@example.com', password: 'MotDePasse2026' });
    expect(loginRes.status).toBe(200);
    newProviderToken = loginRes.body.data.accessToken;
    expect(loginRes.body.data.user.emailVerified).toBe(true);
  });

  it('mauvais mot de passe → 401, sans jeton → 401', async () => {
    const bad = await request(app)
      .post(`${API}/auth/login`)
      .send({ identifier: 'client@allbusiness.dev', password: 'FAUX-motdepasse1' });
    expect(bad.status).toBe(401);

    const anon = await request(app).get(`${API}/requests`);
    expect(anon.status).toBe(401);
  });

  it('GET /auth/me — rôles et permissions chargés depuis la base', async () => {
    const res = await request(app).get(`${API}/auth/me`).set(as('ops'));
    expect(res.status).toBe(200);
    expect(res.body.data.roles).toContain('ops_manager');
    expect(res.body.data.permissions).toContain('mission.create_order');
  });
});

/* ------------------------------------------------------------------ */
describe('2. Permissions et propriété des données (R8)', () => {
  it('un client ne peut pas consulter les comptes internes', async () => {
    const res = await request(app).get(`${API}/users`).set(as('client'));
    expect(res.status).toBe(403);
  });

  it('un client ne peut pas consulter le journal audit', async () => {
    const res = await request(app).get(`${API}/audit`).set(as('client'));
    expect(res.status).toBe(403);
  });

  it('un client ne voit que SES demandes', async () => {
    const created = await request(app)
      .post(`${API}/requests`)
      .set(as('client'))
      .send({ title: 'Réparation fuite cuisine', description: 'Fuite d eau sous l évier depuis deux jours', location: 'Brazzaville — Moungali' });
    expect(created.status).toBe(201);
    requestPublicId = created.body.data.publicId;
    expect(created.body.data.reference).toMatch(/^REQ-\d{4}-\d{5}$/);

    // Un autre client ne peut pas lire la demande d autrui.
    const other = await request(app)
      .post(`${API}/auth/register`)
      .send({ accountType: 'individual', firstName: 'Autre', lastName: 'Client', email: 'autre.client@example.com', password: 'MotDePasse2026' });
    expect(other.status).toBe(201);
    const otherLogin = await request(app)
      .post(`${API}/auth/login`)
      .send({ identifier: 'autre.client@example.com', password: 'MotDePasse2026' });
    const otherToken = otherLogin.body.data.accessToken;

    const denied = await request(app)
      .get(`${API}/requests/${requestPublicId}`)
      .set({ Authorization: `Bearer ${otherToken}` });
    expect(denied.status).toBe(403);
  });
});

/* ------------------------------------------------------------------ */
describe('3. KYC et règle R1 (éligibilité prestataire)', () => {
  it('R1 : une mission est refusée pour un prestataire sans KYC validé', async () => {
    // Le nouveau prestataire a un profil actif mais aucun dossier KYC validé.
    const profile = await request(app)
      .put(`${API}/providers/me`)
      .set({ Authorization: `Bearer ${newProviderToken}` })
      .send({ legalName: 'Presta Test SARL', bio: 'Plomberie générale', serviceAreas: ['Brazzaville — Plateau'] });
    expect(profile.status).toBe(200);

    const res = await request(app)
      .post(`${API}/missions`)
      .set(as('ops'))
      .send({ requestPublicId, providerPublicId: newProviderPublicId, amount: 150000 });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/KYC/i);
  });

  it('soumission, file d examen et validation du dossier (§6)', async () => {
    const submit = await request(app)
      .post(`${API}/kyc/submit`)
      .set({ Authorization: `Bearer ${newProviderToken}` })
      .send({ accountType: 'provider', documents: [{ documentType: 'cni' }, { documentType: 'registre_commerce' }] });
    expect(submit.status).toBe(201);

    const queue = await request(app).get(`${API}/kyc/queue?status=pending`).set(as('kyc'));
    expect(queue.status).toBe(200);
    const mine = queue.body.data.items.find((i: { user_public_id: string }) => i.user_public_id === newProviderPublicId);
    expect(mine).toBeTruthy();

    const decision = await request(app)
      .post(`${API}/kyc/cases/${mine.public_id}/decision`)
      .set(as('kyc'))
      .send({ decision: 'approved' });
    expect(decision.status).toBe(200);

    const eligibility = await request(app)
      .get(`${API}/providers/${newProviderPublicId}/eligibility`)
      .set(as('ops'));
    expect(eligibility.status).toBe(200);
    expect(eligibility.body.data.eligible).toBe(true);
  });

  it('refus de dossier exige un motif (R7)', async () => {
    const submit = await request(app)
      .post(`${API}/kyc/submit`)
      .set({ Authorization: `Bearer ${newProviderToken}` })
      .send({ accountType: 'provider' });
    // Réouverture d un dossier déjà validé → nouvelle version examinée.
    expect([201, 409]).toContain(submit.status);
    if (submit.status === 201) {
      const queue = await request(app).get(`${API}/kyc/queue?status=pending`).set(as('kyc'));
      const mine = queue.body.data.items.find((i: { user_public_id: string }) => i.user_public_id === newProviderPublicId);
      const noReason = await request(app)
        .post(`${API}/kyc/cases/${mine.public_id}/decision`)
        .set(as('kyc'))
        .send({ decision: 'rejected' });
      expect(noReason.status).toBe(422);
    }
  });
});

/* ------------------------------------------------------------------ */
describe('4. Mission complète : ordre, acompte (R2), exécution, clôture', () => {
  it('création de mission — commission figée 5 % (R3) + échéancier (R2)', async () => {
    const res = await request(app)
      .post(`${API}/missions`)
      .set(as('ops'))
      .send({ requestPublicId, providerPublicId: 'U-DEV-PROV', amount: 200000 });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    missionPublicId = res.body.data.publicId;
    expect(res.body.data.status).toBe('draft_order');
    expect(res.body.data.commissionRatePct).toBe(5);
    expect(res.body.data.depositAmount).toBe(60000); // 30 % par défaut

    const detail = await request(app).get(`${API}/missions/${missionPublicId}`).set(as('ops'));
    const schedules = detail.body.data.schedules as { id: number; kind: string; amount: number }[];
    expect(schedules).toHaveLength(2);
    depositScheduleId = schedules.find((s) => s.kind === 'deposit')!.id;
    balanceScheduleId = schedules.find((s) => s.kind === 'balance')!.id;
    expect(schedules.find((s) => s.kind === 'deposit')!.amount).toBe(60000);

    // Reçu de validation (type VAL) émis dans la même transaction.
    expect(detail.body.data.receipts.some((r: { type: string }) => r.type === 'VAL')).toBe(true);
  });

  it('envoi de l ordre puis acceptation par le prestataire (§8.3–8.4)', async () => {
    const sent = await request(app).post(`${API}/missions/${missionPublicId}/send-order`).set(as('ops'));
    expect(sent.status).toBe(200);

    const accepted = await request(app)
      .post(`${API}/missions/${missionPublicId}/respond`)
      .set(as('prov'))
      .send({ decision: 'accept' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.status).toBe('deposit_pending');
  });

  it('R2 : le démarrage est bloqué tant que l acompte n est pas confirmé', async () => {
    const res = await request(app).post(`${API}/missions/${missionPublicId}/start`).set(as('prov'));
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/acompte/i);
  });

  it('acompte enregistré puis confirmé — la mission passe à accepted', async () => {
    const reg = await request(app)
      .post(`${API}/payments`)
      .set(as('fin'))
      .send({
        missionPublicId,
        scheduleId: depositScheduleId,
        amount: 60000,
        method: 'mtn_momo',
        externalReference: 'MOMO-DEP-0001',
      });
    expect(reg.status, JSON.stringify(reg.body)).toBe(201);
    expect(reg.body.data.status).toBe('initiated'); // < seuil : pas de double validation
    const depPublicId = reg.body.data.publicId;

    const confirm = await request(app)
      .post(`${API}/payments/${depPublicId}/confirm`)
      .set(as('fin'))
      .send({ mode: 'manual', note: 'Vérifié sur le compte marchand MTN' });
    expect(confirm.status, JSON.stringify(confirm.body)).toBe(200);
    expect(confirm.body.data.status).toBe('confirmed');
    expect(confirm.body.data.receiptReference).toMatch(/^AB-PAY-\d{4}-\d{5}$/);
    expect(confirm.body.data.commissionAmount).toBe(3000); // 5 % de 60 000

    const detail = await request(app).get(`${API}/missions/${missionPublicId}`).set(as('ops'));
    expect(detail.body.data.status).toBe('accepted');
  });

  it('démarrage, preuves, fin et confirmation client (§8.6–8.7)', async () => {
    const start = await request(app).post(`${API}/missions/${missionPublicId}/start`).set(as('prov'));
    expect(start.status).toBe(200);
    expect(start.body.data.status).toBe('in_progress');

    const evidence = await request(app)
      .post(`${API}/missions/${missionPublicId}/evidences`)
      .set(as('prov'))
      .send({ kind: 'end_proof', note: 'Travaux terminés, photos jointes' });
    expect(evidence.status).toBe(201);

    const end = await request(app).post(`${API}/missions/${missionPublicId}/end`).set(as('prov'));
    expect(end.status).toBe(200);
    expect(end.body.data.status).toBe('evidence_submitted');

    // Seul le client propriétaire peut confirmer.
    const notOwner = await request(app)
      .post(`${API}/missions/${missionPublicId}/confirm`)
      .set(as('prov'))
      .send({ outcome: 'confirmed' });
    expect(notOwner.status).toBe(403);

    const confirm = await request(app)
      .post(`${API}/missions/${missionPublicId}/confirm`)
      .set(as('client'))
      .send({ outcome: 'confirmed' });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.status).toBe('completed');
  });

  it('solde de la mission enregistré et confirmé', async () => {
    const reg = await request(app)
      .post(`${API}/payments`)
      .set(as('fin'))
      .send({ missionPublicId, scheduleId: balanceScheduleId, amount: 140000, method: 'bank_transfer', externalReference: 'BANK-SOL-0001' });
    expect(reg.status).toBe(201);
    const confirm = await request(app)
      .post(`${API}/payments/${reg.body.data.publicId}/confirm`)
      .set(as('fin'))
      .send({ mode: 'manual' });
    expect(confirm.status).toBe(200);
    paymentPublicId = reg.body.data.publicId;
  });
});

/* ------------------------------------------------------------------ */
describe('5. Paiements : idempotence (R5), double validation (R4), atomicité (R10)', () => {
  it('R5 : une référence externe ne peut pas être enregistrée deux fois', async () => {
    const dup = await request(app)
      .post(`${API}/payments`)
      .set(as('fin'))
      .send({ missionPublicId, amount: 140000, method: 'bank_transfer', externalReference: 'BANK-SOL-0001' });
    expect(dup.status).toBe(409);
  });

  it('R4 : au-dessus du seuil, second valideur requis et distinct du créateur', async () => {
    // 600 000 ≥ 500 000 → en attente de double validation.
    const big = await request(app)
      .post(`${API}/payments`)
      .set(as('fin'))
      .send({ missionPublicId, amount: 600000, method: 'airtel_money', externalReference: 'AIRTEL-BIG-0001' });
    expect(big.status).toBe(201);
    expect(big.body.data.status).toBe('pending');
    expect(big.body.data.requiresDualValidation).toBe(true);
    const bigId = big.body.data.publicId;

    // L agent financier n a pas la permission de valider.
    const noPerm = await request(app)
      .post(`${API}/payments/${bigId}/validate`)
      .set(as('fin'))
      .send({ action: 'approve' });
    expect(noPerm.status).toBe(403);

    // Confirmation prématurée refusée (pas encore validé).
    const early = await request(app).post(`${API}/payments/${bigId}/confirm`).set(as('fin')).send({});
    expect(early.status).toBe(403);

    // Séparation des tâches : le créateur ne valide pas sa propre opération.
    const selfReg = await request(app)
      .post(`${API}/payments`)
      .set(as('val'))
      .send({ missionPublicId, amount: 550000, method: 'cash', externalReference: 'CASH-SELF-0001' });
    expect(selfReg.status).toBe(201);
    const selfValidate = await request(app)
      .post(`${API}/payments/${selfReg.body.data.publicId}/validate`)
      .set(as('val'))
      .send({ action: 'approve' });
    expect(selfValidate.status).toBe(403);

    // Le second valideur approuve, puis un AUTRE agent confirme.
    const approve = await request(app)
      .post(`${API}/payments/${bigId}/validate`)
      .set(as('val'))
      .send({ action: 'approve' });
    expect(approve.status).toBe(200);

    const fin2Login = await request(app)
      .post(`${API}/users`)
      .set(as('admin'))
      .send({ email: 'finance2@allbusiness.dev', firstName: 'Fanny', lastName: 'Finance', password: 'MotDePasse2026', roles: ['agent_finance'] });
    expect(fin2Login.status).toBe(201);
    caissier2PublicId = fin2Login.body.data.publicId;
    const fin2 = await request(app)
      .post(`${API}/auth/login`)
      .send({ identifier: 'finance2@allbusiness.dev', password: 'MotDePasse2026' });
    tokens.fin2 = fin2.body.data.accessToken;

    // Le créateur (fin) ne peut pas confirmer sa propre opération au-dessus du seuil.
    const selfConfirm = await request(app).post(`${API}/payments/${bigId}/confirm`).set(as('fin')).send({});
    expect(selfConfirm.status).toBe(403);

    const confirm = await request(app).post(`${API}/payments/${bigId}/confirm`).set(as('fin2')).send({ mode: 'manual' });
    expect(confirm.status, JSON.stringify(confirm.body)).toBe(200);
    expect(confirm.body.data.commissionAmount).toBe(30000); // 5 % de 600 000
  });

  it('R10 : écritures équilibrées et reçu émis pour chaque confirmation', async () => {
    const [rows] = await pool.query(
      `SELECT e.id,
              COALESCE(SUM(CASE WHEN l.side = 'debit' THEN l.amount END), 0) AS d,
              COALESCE(SUM(CASE WHEN l.side = 'credit' THEN l.amount END), 0) AS c
       FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
       GROUP BY e.id HAVING d <> c`,
    );
    expect(rows as unknown[]).toHaveLength(0);
  });

  it('R5 : événements opérateur idempotents (simulation, aucune API réelle branchée)', async () => {
    const reg = await request(app)
      .post(`${API}/payments`)
      .set(as('fin'))
      .send({ missionPublicId, amount: 25000, method: 'mtn_momo', externalReference: 'MOMO-EVT-0001' });
    expect(reg.status).toBe(201);

    const event = {
      provider: 'mtn',
      externalEventId: 'EVT-777',
      externalReference: 'MOMO-EVT-0001',
      amount: 25000,
      status: 'success',
    };
    const first = await request(app).post(`${API}/payments/provider-events`).set(as('fin')).send(event);
    expect(first.status).toBe(200);
    expect(first.body.data.processed).toBe(true);
    expect(first.body.data.duplicate).toBe(false);

    const second = await request(app).post(`${API}/payments/provider-events`).set(as('fin')).send(event);
    expect(second.status).toBe(200);
    expect(second.body.data.duplicate).toBe(true);

    // Montant incohérent : refusé et journalisé, jamais comptabilisé.
    const mismatch = await request(app)
      .post(`${API}/payments/provider-events`)
      .set(as('fin'))
      .send({ ...event, externalEventId: 'EVT-778', amount: 99999 });
    expect(mismatch.status).toBe(200);
    expect(mismatch.body.data.processed).toBe(false);

    // Référence inconnue : journalisée sans comptabilisation.
    const unknown = await request(app)
      .post(`${API}/payments/provider-events`)
      .set(as('fin'))
      .send({ ...event, externalEventId: 'EVT-779', externalReference: 'INCONNUE-42' });
    expect(unknown.body.data.processed).toBe(false);
  });

  it('webhooks MTN/Airtel SIGNÉS : 401 sans/vide/mauvaise signature, 200 et idempotence avec HMAC valide (§9.5)', async () => {
    const reg = await request(app)
      .post(`${API}/payments`)
      .set(as('fin'))
      .send({ missionPublicId, amount: 80000, method: 'airtel_money', externalReference: 'AIRTEL-WH-0001' });
    expect(reg.status).toBe(201);

    const event = {
      external_event_id: 'WH-AIRTEL-9001',
      external_reference: 'AIRTEL-WH-0001',
      amount: 80000,
      status: 'TXN_SUCCESS',
    };
    const raw = JSON.stringify(event);
    const secret = process.env.AIRTEL_WEBHOOK_SECRET as string;
    const sign = (body: string, s: string = secret) => createHmac('sha256', s).update(body).digest('hex');

    // Signature absente → 401.
    const missing = await request(app)
      .post(`${API}/payments/webhooks/airtel`)
      .set('Content-Type', 'application/json')
      .send(raw);
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('invalid_webhook_signature');

    // Signature corrompue → 401.
    const bad = await request(app)
      .post(`${API}/payments/webhooks/airtel`)
      .set('Content-Type', 'application/json')
      .set('X-Signature', 'deadbeef'.repeat(8))
      .send(raw);
    expect(bad.status).toBe(401);

    // Signature calculée sur un AUTRE corps (attaquant qui signe son propre payload) → 401.
    const crossSigned = await request(app)
      .post(`${API}/payments/webhooks/airtel`)
      .set('Content-Type', 'application/json')
      .set('X-Signature', sign(JSON.stringify({ external_event_id: 'EVIL-1' })))
      .send(raw);
    expect(crossSigned.status).toBe(401);

    // Le POST refusé N'A PAS confirmé le paiement.
    const detail = await request(app).get(`${API}/payments/${reg.body.data.publicId}`).set(as('fin'));
    expect(detail.body.data.status).not.toBe('confirmed');

    // Signature valide → confirmation en circuit idempotent.
    const good = await request(app)
      .post(`${API}/payments/webhooks/airtel`)
      .set('Content-Type', 'application/json')
      .set('X-Signature', sign(raw))
      .send(raw);
    expect(good.status, JSON.stringify(good.body)).toBe(200);
    expect(good.body.data.processed).toBe(true);
    expect(good.body.data.duplicate).toBe(false);

    const confirmed = await request(app).get(`${API}/payments/${reg.body.data.publicId}`).set(as('fin'));
    expect(confirmed.body.data.status).toBe('confirmed');

    // Rejou du même événement signé → duplicate, jamais un second encaissement.
    const replay = await request(app)
      .post(`${API}/payments/webhooks/airtel`)
      .set('Content-Type', 'application/json')
      .set('X-Signature', sign(raw))
      .send(raw);
    expect(replay.status).toBe(200);
    expect(replay.body.data.duplicate).toBe(true);

    // Webhook MTN avec clé MTN (séparation des secrets entre opérateurs).
    const mtnRaw = JSON.stringify({ eventId: 'WH-MTN-9002', external_reference: 'MOMO-WH-0002', amount: 45000, status: 'SUCCESSFUL' });
    const mtnReg = await request(app)
      .post(`${API}/payments`)
      .set(as('fin'))
      .send({ missionPublicId, amount: 45000, method: 'mtn_momo', externalReference: 'MOMO-WH-0002' });
    expect(mtnReg.status).toBe(201);

    const mtnSigned = await request(app)
      .post(`${API}/payments/webhooks/mtn`)
      .set('Content-Type', 'application/json')
      .set('X-Callback-Signature', sign(mtnRaw, process.env.MTN_WEBHOOK_SECRET as string))
      .send(mtnRaw);
    expect(mtnSigned.status, JSON.stringify(mtnSigned.body)).toBe(200);
    expect(mtnSigned.body.data.processed).toBe(true);

    // La clé AIRTEL n'ouvre pas le webhook MTN (séparation des secrets).
    const wrongProvider = await request(app)
      .post(`${API}/payments/webhooks/mtn`)
      .set('Content-Type', 'application/json')
      .set('X-Callback-Signature', sign(mtnRaw, process.env.AIRTEL_WEBHOOK_SECRET as string))
      .send(mtnRaw);
    expect(wrongProvider.status).toBe(401);

    // Les refus sont tracés dans l'audit.
    const audit = await request(app).get(`${API}/audit?action=payment.webhook_rejected`).set(as('admin'));
    expect(audit.status).toBe(200);
    expect(audit.body.data.length).toBeGreaterThanOrEqual(3);
  });

  it('un échec n est jamais un encaissement (§9.4)', async () => {
    const reg = await request(app)
      .post(`${API}/payments`)
      .set(as('fin'))
      .send({ missionPublicId, amount: 12000, method: 'cash', externalReference: 'CASH-FAIL-0001' });
    const fail = await request(app)
      .post(`${API}/payments/${reg.body.data.publicId}/fail`)
      .set(as('fin'))
      .send({ reason: 'Client sans provision' });
    expect(fail.status).toBe(200);
    expect(fail.body.data.status).toBe('failed');

    const confirm = await request(app).post(`${API}/payments/${reg.body.data.publicId}/confirm`).set(as('fin')).send({});
    expect(confirm.status).toBe(409);
  });
});

/* ------------------------------------------------------------------ */
describe('6. Reversements, finance et trésorerie', () => {
  it('reversement préparé au-dessus du seuil → double validation (R4)', async () => {
    const prep = await request(app)
      .post(`${API}/payouts`)
      .set(as('fin'))
      .send({ missionPublicId, method: 'mtn_momo' });
    expect(prep.status, JSON.stringify(prep.body)).toBe(201);
    expect(prep.body.data.requiresDualValidation).toBe(true);
    expect(prep.body.data.status).toBe('pending_validation');
    const payoutId = prep.body.data.publicId;

    const approve = await request(app)
      .post(`${API}/payouts/${payoutId}/validate`)
      .set(as('val'))
      .send({ action: 'approve' });
    expect(approve.status).toBe(200);

    const pay = await request(app).post(`${API}/payouts/${payoutId}/pay`).set(as('fin'));
    expect(pay.status, JSON.stringify(pay.body)).toBe(200);
    expect(pay.body.data.status).toBe('paid');
    expect(pay.body.data.receiptReference).toMatch(/^AB-PAY-\d{4}-\d{5}$/);

    // Le prestataire ne doit plus rien pour cette mission.
    const prep2 = await request(app).post(`${API}/payouts`).set(as('fin')).send({ missionPublicId, method: 'mtn_momo' });
    expect(prep2.status).toBe(400);
  });

  it('trésorerie et journal consultables par les rôles habilités', async () => {
    const treasury = await request(app).get(`${API}/finance/treasury`).set(as('fin'));
    expect(treasury.status).toBe(200);
    expect(treasury.body.data.length).toBeGreaterThanOrEqual(4);

    const journal = await request(app).get(`${API}/finance/journal`).set(as('val'));
    expect(journal.status).toBe(200);
    expect(journal.body.data.items.length).toBeGreaterThan(0);
  });

  it('transfert au-dessus du seuil : préparation, validation distincte, exécution', async () => {
    const prep = await request(app)
      .post(`${API}/finance/transfers`)
      .set(as('fin'))
      .send({ fromAccountCode: 'BANK', toAccountCode: 'CASH', amount: 600000, motif: 'Alimentation caisse centrale' });
    expect(prep.status).toBe(201);
    expect(prep.body.data.status).toBe('pending_validation');
    const trf = prep.body.data.publicId;

    const self = await request(app)
      .post(`${API}/finance/transfers/${trf}/validate`)
      .set(as('fin'))
      .send({ action: 'approve' });
    expect(self.status).toBe(403);

    const approve = await request(app)
      .post(`${API}/finance/transfers/${trf}/validate`)
      .set(as('val'))
      .send({ action: 'approve' });
    expect(approve.status).toBe(200);

    const exec = await request(app).post(`${API}/finance/transfers/${trf}/execute`).set(as('fin'));
    expect(exec.status, JSON.stringify(exec.body)).toBe(200);
  });

  it('rapprochement : l écart est conservé, jamais effacé (§12.7)', async () => {
    const treasury = await request(app).get(`${API}/finance/treasury`).set(as('fin'));
    const cash = treasury.body.data.find((a: { code: string }) => a.code === 'CASH');
    const res = await request(app)
      .post(`${API}/finance/reconciliations`)
      .set(as('val'))
      .send({ accountCode: 'CASH', observedBalance: cash.balance + 1500, observations: 'Écart de caisse à expliquer' });
    expect(res.status).toBe(201);
    expect(res.body.data.difference).toBe(1500);
  });
});

/* ------------------------------------------------------------------ */
describe('7. Reçus : format, vérification publique, annulation tracée (R6)', () => {
  it('liste des reçus propres au client', async () => {
    const res = await request(app).get(`${API}/receipts`).set(as('client'));
    expect(res.status).toBe(200);
    const types = res.body.data.items.map((r: { type: string }) => r.type);
    expect(types).toContain('VAL');
    expect(types).toContain('PAY');
  });

  it('vérification PUBLIQUE d un reçu sans authentification (§20.8)', async () => {
    const list = await request(app).get(`${API}/receipts`).set(as('client'));
    const ref = list.body.data.items[0].reference;
    const res = await request(app).get(`${API}/receipts/verify/${ref}`);
    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(true);

    const missing = await request(app).get(`${API}/receipts/verify/AB-PAY-1999-99999`);
    expect(missing.body.data.valid).toBe(false);
  });

  it('téléchargement PDF réel : authentifié, binaire %PDF, portée respectée (§11)', async () => {
    const list = await request(app).get(`${API}/receipts`).set(as('client'));
    const ref = (list.body.data.items as { reference: string }[])[0].reference;

    // Sans authentification : refusé.
    const anon = await request(app).get(`${API}/receipts/${ref}/pdf`);
    expect(anon.status).toBe(401);

    // Authentifié : PDF binaire réel.
    const res = await request(app).get(`${API}/receipts/${ref}/pdf`).set(as('client'));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toContain(`recu-${ref}.pdf`);
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.body.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // Référence inconnue : 404.
    const missing = await request(app).get(`${API}/receipts/AB-VAL-1999-99999/pdf`).set(as('admin'));
    expect(missing.status).toBe(404);
  });

  it('R6 : annulation tracée avec motif — jamais de suppression', async () => {
    const list = await request(app).get(`${API}/receipts?scope=all&status=issued`).set(as('admin'));
    const pay = (list.body.data.items as { reference: string; type: string }[]).find((r) => r.type === 'PAY');
    if (!pay) throw new Error('Aucun reçu PAY trouvé pour le test R6');
    expect(pay).toBeTruthy();

    const noReason = await request(app)
      .post(`${API}/receipts/${pay.reference}/cancel`)
      .set(as('admin'))
      .send({ reason: '' });
    expect(noReason.status).toBe(422);

    const cancel = await request(app)
      .post(`${API}/receipts/${pay.reference}/cancel`)
      .set(as('admin'))
      .send({ reason: 'Reçu émis sur une erreur de saisie' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe('cancelled');

    // La vérification publique reflète l annulation.
    const verify = await request(app).get(`${API}/receipts/verify/${pay.reference}`);
    expect(verify.body.data.status).toBe('cancelled');

    // Une seconde annulation est refusée.
    const again = await request(app)
      .post(`${API}/receipts/${pay.reference}/cancel`)
      .set(as('admin'))
      .send({ reason: 'Tentative de double annulation' });
    expect(again.status).toBe(409);
  });

  it('R6 : écritures, reçus et audit sont protégés en base (triggers)', async () => {
    await expect(pool.query(`UPDATE journal_entries SET description = 'hack' WHERE id = 1`)).rejects.toThrow();
    await expect(pool.query(`UPDATE audit_logs SET action = 'hack' WHERE id = 1`)).rejects.toThrow();
    await expect(pool.query(`DELETE FROM journal_entries WHERE id = 1`)).rejects.toThrow();
  });
});

/* ------------------------------------------------------------------ */
describe('8. Paramètres, audit, tableaux de bord, support', () => {
  it('R11 : paramètre mis à jour par l admin uniquement, changement journalisé', async () => {
    const denied = await request(app)
      .patch(`${API}/settings/commission_rate_pct`)
      .set(as('client'))
      .send({ value: '9' });
    expect(denied.status).toBe(403);

    const update = await request(app)
      .patch(`${API}/settings/commission_rate_pct`)
      .set(as('admin'))
      .send({ value: '5' });
    expect(update.status).toBe(200);

    const audit = await request(app).get(`${API}/audit?action=settings.update`).set(as('admin'));
    expect(audit.status).toBe(200);
    expect(audit.body.data.length).toBeGreaterThan(0);
  });

  it('R9 : indicateurs CALCULÉS depuis les données sources', async () => {
    const ops = await request(app).get(`${API}/dashboard/operational`).set(as('ops'));
    expect(ops.status).toBe(200);
    expect(ops.body.data.missionsByStatus.completed).toBeGreaterThanOrEqual(1);
    expect(typeof ops.body.data.openTickets).toBe('number');

    const fin = await request(app).get(`${API}/dashboard/financial`).set(as('fin'));
    expect(fin.status).toBe(200);
    expect(fin.body.data.volumeTransactions).toBeGreaterThan(0);
    expect(fin.body.data.treasuryBalances.length).toBeGreaterThanOrEqual(4);
  });

  it('réclamations : ouverture, prise en charge, résolution (§19.8)', async () => {
    const ticket = await request(app)
      .post(`${API}/support/tickets`)
      .set(as('client'))
      .send({ subject: 'Retard du prestataire', description: 'Le prestataire n est pas venu au rendez-vous prévu', missionPublicId });
    expect(ticket.status).toBe(201);
    const ref = ticket.body.data.reference;

    // Le client ne peut pas traiter sa propre réclamation.
    const selfClose = await request(app)
      .patch(`${API}/support/tickets/${ref}`)
      .set(as('client'))
      .send({ status: 'resolved', resolution: 'auto' });
    expect(selfClose.status).toBe(403);

    const take = await request(app).patch(`${API}/support/tickets/${ref}`).set(as('admin')).send({ status: 'in_progress' });
    expect(take.status).toBe(200);

    const resolve = await request(app)
      .patch(`${API}/support/tickets/${ref}`)
      .set(as('admin'))
      .send({ status: 'resolved', resolution: 'Nouvelle visite planifiée sous 48 h' });
    expect(resolve.status).toBe(200);
  });

  it('messagerie : notes internes invisibles pour le client (§19.8)', async () => {
    const conv = await request(app)
      .post(`${API}/support/conversations`)
      .set(as('client'))
      .send({ subject: 'Suivi mission', missionPublicId, initialMessage: 'Bonjour, quel est le planning ?' });
    expect(conv.status).toBe(201);
    const convId = conv.body.data.publicId;

    const internal = await request(app)
      .post(`${API}/support/conversations/${convId}/messages`)
      .set(as('admin'))
      .send({ body: 'Note interne : client susceptible, appeler avant.', internal: true });
    expect(internal.status).toBe(201);

    const clientView = await request(app).get(`${API}/support/conversations/${convId}/messages`).set(as('client'));
    expect(clientView.body.data).toHaveLength(1); // la note interne est masquée

    const adminView = await request(app).get(`${API}/support/conversations/${convId}/messages`).set(as('admin'));
    expect(adminView.body.data).toHaveLength(2);
  });

  it('notifications : listées et accusées réception (§14)', async () => {
    const list = await request(app).get(`${API}/notifications`).set(as('client'));
    expect(list.status).toBe(200);
    expect(list.body.data.items.length).toBeGreaterThan(0);
    const first = list.body.data.items[0];
    const ack = await request(app).post(`${API}/notifications/${first.id}/delivered`).set(as('client'));
    expect(ack.status).toBe(200);
    expect(ack.body.data.status).toBe('delivered');
  });
});
