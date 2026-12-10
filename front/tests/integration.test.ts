// Tests d'intégration ALL BUSINESS — parcours réel de bout en bout contre MySQL.
// Chaque assertion vérifie une règle du cahier des charges (R1→R11) via l'API HTTP.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createHmac } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { createApp } from '../../backend/src/app.js';
import { pool } from '../../backend/src/config/database.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';

const app = createApp();
const API = '/api/v1';
const DEV_PWD = 'allbusiness';

/** Jetons mémorisés : une seule connexion par acteur (limite de débit respectée). */
const tokens: Record<string, string> = {};

/** PNG 1×1 valide : tracé de signature minimal pour vérifier l'incorporation PDF. */
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAKAAAAAyCAYAAADbYdBlAAABaklEQVR4nO3SQW7DMBBDUV+kV+r5exsHRZBFYbSxLNWfM+TibZNPj7Z937cICh4Q3vCA8IYHhDc8ILzhAeENDwhveEB4wwPCGx4Q3vCA8IYHhDc8oLqPz6/9LLpVER5QzciDy2N8Dw+oYNWjy2M8wgOUrX48eYhHeICiOx5JHuITHqCEehDODxEPUKHwABwfIh5AUzy400PEA5SOTDdVbJyFB+Sw/XpH4AE55PV+umcFPCDHm9tRecu3rfoAt4P9tovuuWrrMKL7kc7uq7ix5ZE6HGZmL90zot3BuuyY3V1le5vjVT2A+3coP6Bab77JT6VHVGjM9/nb8ACFEYpNyhS/16vj8gBihEJDVao3LDFC5eN1oHbDpT+2csgd/+FM5Yb/9gejY1b+VtS54W0jZtBHckDdUHYIfRBnd95QZgz90YO5IT4uvOEB4Q0PCG94QHjDA8IbHhDe8IDwhgeENzwgvOEB4Q0PCG8PTzcJBS6Sd7YAAAAASUVORK5CYII=';

/** Décompresse les flux du PDF et décode les chaînes hexadécimales du texte. */
function pdfText(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const content = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
    .map((match) => {
      try {
        return inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1');
      } catch {
        return '';
      }
    })
    .join('\n');
  // PDFKit encode les textes en chaînes hexadécimales dans les opérateurs TJ.
  return [...content.matchAll(/<([0-9A-Fa-f]+)>/g)]
    .map((match) => Buffer.from(match[1], 'hex').toString('latin1'))
    .join('');
}

function futureDate(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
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
  tokens.kyc = await login('kyc@allbusiness.dev');
  tokens.fin = await login('finance@allbusiness.dev');
  tokens.client = await login('client@allbusiness.dev');
  tokens.prov = await login('provider@allbusiness.dev');
  // 29/10 : rôles ops_manager / validateur supprimés (fusion §4.13/4.14) —
  // leurs attributions reviennent à l'administrateur principal : alias de jeton.
  tokens.ops = tokens.admin;
  tokens.val = tokens.admin;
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

  it('inscription sans OTP — le compte est activé directement (§5.1)', async () => {
    // Un prestataire est lié à son secteur dès l'inscription (§7.2) : le schéma l'exige.
    const [catRows] = await pool.query(
      'SELECT id FROM service_categories WHERE status = ? ORDER BY id LIMIT 1',
      ['active'],
    );
    const sectorId = (catRows as { id: number }[])[0]?.id;
    expect(sectorId).toBeTruthy();

    const res = await request(app)
      .post(`${API}/auth/register`)
      .send({
        accountType: 'provider',
        firstName: 'Test',
        lastName: 'Presta',
        // Numéro saisi avec l'indicatif : il doit être accepté (normalisation serveur).
        phone: '+242061111222',
        email: 'presta.test@example.com',
        password: 'MotDePasse2026',
        // Date de naissance OBLIGATOIRE pour un prestataire : 18 ans révolus exigés
        // (contrôle identique côté formulaire — règle du 03/11).
        profileDetails: { birthDate: '1995-04-12', country: 'Congo' },
        providerProfile: {
          services: 'Plomberie générale, installation et dépannage',
          sectorId,
        },
      });
    expect(res.status).toBe(201);
    newProviderPublicId = res.body.data.publicId;

    // OTP supprimé : le compte est créé et activé directement, sans code de vérification.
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
    // 29/10 : ops_manager a été supprimé — « ops » est désormais l'administrateur principal.
    expect(res.body.data.roles).toContain('admin');
    expect(res.body.data.roles).not.toContain('ops_manager');
    // Fonctionnalités ex-4.8 conservées, portées par le rôle admin.
    expect(res.body.data.permissions).toContain('mission.create_order');
  });
});

/* ------------------------------------------------------------------ */
// Règles du 03/11 : téléphone par PAYS, nationalité automatique et 18 ans révolus.
// Les MÊMES règles sont appliquées par le formulaire et par l'API (référentiel partagé).
describe('1bis. Inscription — pays, téléphone et âge (§5.1)', () => {
  const suffix = Date.now();
  const base = (over: Record<string, unknown>) => ({
    accountType: 'individual',
    firstName: 'Test',
    lastName: 'Pays',
    password: 'MotDePasse2026',
    address: '12, avenue de la Paix',
    ...over,
  });

  it('Congo : préfixe non autorisé refusé (07 → 04, 05 ou 06 uniquement)', async () => {
    const res = await request(app).post(`${API}/auth/register`).send(base({
      email: `pays.bad.${suffix}@example.com`,
      phone: '071234567',
      country: 'Congo',
      profileDetails: { birthDate: '1998-06-15', country: 'Congo' },
    }));
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain('04, 05 ou 06');
  });

  it('Congo : trop court → 422 puis 04 123 45 67 accepté (201)', async () => {
    const tropCourt = await request(app).post(`${API}/auth/register`).send(base({
      email: `pays.court.${suffix}@example.com`,
      phone: '0612345',
      country: 'Congo',
      profileDetails: { birthDate: '1998-06-15', country: 'Congo' },
    }));
    expect(tropCourt.status).toBe(422);

    const ok = await request(app).post(`${API}/auth/register`).send(base({
      email: `pays.congo.${suffix}@example.com`,
      phone: '04 123 45 67',
      country: 'Congo',
      profileDetails: { birthDate: '1998-06-15', country: 'Congo' },
    }));
    expect(ok.status).toBe(201);
    const [rows] = await pool.query('SELECT phone FROM users WHERE email = ?', [`pays.congo.${suffix}@example.com`]);
    expect((rows as { phone: string }[])[0]?.phone).toBe('041234567');
  });

  it('Gabon (8 chiffres), Cameroun (9), RDC (9-10) et RCA (8) : format propre à chaque pays', async () => {
    const cas: Array<{ country: string; phone: string; stored: string }> = [
      { country: 'Gabon', phone: '06 12 34 56', stored: '06123456' },
      { country: 'Cameroun', phone: '6 99 99 99 99', stored: '699999999' },
      { country: 'RDC', phone: '09 99 99 99 99', stored: '0999999999' },
      { country: 'RCA', phone: '70 12 34 56', stored: '70123456' },
    ];
    for (const [i, c] of cas.entries()) {
      const email = `pays.${c.country.toLowerCase()}.${suffix}.${i}@example.com`;
      const res = await request(app).post(`${API}/auth/register`).send(base({
        email,
        phone: c.phone,
        country: c.country,
        profileDetails: { birthDate: '1998-06-15', country: c.country },
      }));
      expect(res.status, `${c.country} → ${JSON.stringify(res.body)}`).toBe(201);
      const [rows] = await pool.query('SELECT phone FROM users WHERE email = ?', [email]);
      expect((rows as { phone: string }[])[0]?.phone, c.country).toBe(c.stored);
    }

    // Un numéro congolais soumis pour le Gabon doit être refusé (règle du pays choisi).
    const croise = await request(app).post(`${API}/auth/register`).send(base({
      email: `pays.croise.${suffix}@example.com`,
      phone: '0612345678',
      country: 'Gabon',
      profileDetails: { birthDate: '1998-06-15', country: 'Gabon' },
    }));
    expect(croise.status).toBe(422);
    expect(JSON.stringify(croise.body)).toContain('gabonais');
  });

  it("date de naissance : naissance en 2009 → 422 (18 ans non atteints)", async () => {
    const res = await request(app).post(`${API}/auth/register`).send(base({
      email: `pays.mineur.${suffix}@example.com`,
      phone: '061111222',
      country: 'Congo',
      profileDetails: { birthDate: '2009-05-05', country: 'Congo' },
    }));
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain('18 ans');
  });

  it('date de naissance : naissance en 2008 (18 ans révolus) → 201', async () => {
    const res = await request(app).post(`${API}/auth/register`).send(base({
      email: `pays.majeur.${suffix}@example.com`,
      phone: '062222333',
      country: 'Congo',
      profileDetails: { birthDate: '2008-01-01', country: 'Congo' },
    }));
    expect(res.status).toBe(201);
  });

  it('entreprise : secteur d\'activité ET contact principal obligatoires', async () => {
    const sansRien = await request(app).post(`${API}/auth/register`).send(base({
      accountType: 'company',
      email: `pays.societe.${suffix}@example.com`,
      phone: '061234567',
      businessName: 'BTP Congo SARL',
      country: 'Congo',
      profileDetails: { birthDate: '1985-03-03', country: 'Congo' },
    }));
    expect(sansRien.status).toBe(422);
    expect(JSON.stringify(sansRien.body)).toContain("secteur d'activité");
    expect(JSON.stringify(sansRien.body)).toContain('contact principal');

    const contactInvalide = await request(app).post(`${API}/auth/register`).send(base({
      accountType: 'company',
      email: `pays.societe2.${suffix}@example.com`,
      phone: '061234567',
      businessName: 'BTP Congo SARL',
      country: 'Congo',
      profileDetails: {
        birthDate: '1985-03-03',
        country: 'Congo',
        companyContact: '071234567',
        companySectorId: 1,
      },
    }));
    expect(contactInvalide.status).toBe(422);
    expect(JSON.stringify(contactInvalide.body)).toContain('Contact principal');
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
describe('2bis. Gestion des dates (futur, ordre, historique légitime)', () => {
  it('refuse une date de début passée avec un message explicite', async () => {
    const res = await request(app)
      .post(`${API}/requests`)
      .set(as('client'))
      .send({
        title: 'Demande avec date passée',
        description: 'Cette demande doit être refusée par la validation des dates.',
        location: 'Brazzaville — Centre',
        desiredStartDate: '2000-01-01',
        desiredEndDate: futureDate(5),
      });
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain('date de début');
    expect(JSON.stringify(res.body)).toContain("aujourd'hui ou une date future");
  });

  it('refuse une date de fin antérieure ou égale au début', async () => {
    const res = await request(app)
      .post(`${API}/requests`)
      .set(as('client'))
      .send({
        title: 'Demande avec dates incohérentes',
        description: 'La date de fin doit être strictement postérieure au début.',
        location: 'Brazzaville — Centre',
        desiredStartDate: futureDate(5),
        desiredEndDate: futureDate(5),
      });
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain('strictement postérieure');
  });

  it('accepte des dates futures cohérentes puis préserve des dates historiques inchangées', async () => {
    const created = await request(app)
      .post(`${API}/requests`)
      .set(as('client'))
      .send({
        title: 'Demande avec dates valides',
        description: 'Cette demande vérifie la conservation des dates historiques.',
        location: 'Brazzaville — Centre',
        desiredStartDate: futureDate(5),
        desiredEndDate: futureDate(8),
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const publicId = created.body.data.publicId;

    // Dossier historique légitime : dates passées déjà enregistrées.
    await pool.execute(
      'UPDATE service_requests SET desired_start_date = ?, desired_end_date = ? WHERE public_id = ?',
      ['2020-01-01', '2020-02-01', publicId],
    );

    // Une mise à jour qui renvoie les mêmes dates ne doit pas les rejeter.
    const unchanged = await request(app)
      .patch(`${API}/requests/${publicId}`)
      .set(as('ops'))
      .send({ desiredStartDate: '2020-01-01', desiredEndDate: '2020-02-01', title: 'Demande historique conservée' });
    expect(unchanged.status, JSON.stringify(unchanged.body)).toBe(200);

    // En revanche, une nouvelle date passée est refusée.
    const changed = await request(app)
      .patch(`${API}/requests/${publicId}`)
      .set(as('ops'))
      .send({ desiredStartDate: '2020-01-02' });
    expect(changed.status).toBe(422);
    expect(JSON.stringify(changed.body)).toContain('date de début');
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

  it('R1 : un KYC rejeté bloque l attribution d une mission par appel direct à l API, sans rien créer', async () => {
    // Nouvelle soumission puis rejet explicite : le dernier dossier n est plus validé.
    const submit = await request(app)
      .post(`${API}/kyc/submit`)
      .set({ Authorization: `Bearer ${newProviderToken}` })
      .send({ accountType: 'provider' });
    expect([201, 409]).toContain(submit.status);

    const queue = await request(app).get(`${API}/kyc/queue?status=pending`).set(as('kyc'));
    expect(queue.status).toBe(200);
    const mine = queue.body.data.items.find((i: { user_public_id: string }) => i.user_public_id === newProviderPublicId);
    if (mine) {
      const reject = await request(app)
        .post(`${API}/kyc/cases/${mine.public_id}/decision`)
        .set(as('kyc'))
        .send({ decision: 'rejected', reason: 'Documents illisibles (vérification de la règle R1)' });
      expect(reject.status).toBe(200);
    }

    const countMissions = async (): Promise<number> => {
      const [rows] = await pool.query(
        `SELECT COUNT(*) AS n FROM missions m JOIN users u ON u.id = m.provider_user_id WHERE u.public_id = ?`,
        [newProviderPublicId],
      );
      return Number((rows as { n: number }[])[0]?.n ?? 0);
    };

    expect(await countMissions()).toBe(0);

    // Appel DIRECT à l API, sans passer par l interface : le serveur doit refuser.
    const res = await request(app)
      .post(`${API}/missions`)
      .set(as('ops'))
      .send({ requestPublicId, providerPublicId: newProviderPublicId, amount: 90000 });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/KYC/i);
    expect(JSON.stringify(res.body.error.details ?? {})).toMatch(/KYC/i);

    // Aucune mission n a été persistée par la tentative.
    expect(await countMissions()).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
describe('4. Mission complète : ordre, acompte (R2), exécution, clôture', () => {
  it('création de mission — commission figée 5 % (R3) + échéancier (R2)', async () => {
    // Dates nouvelles : début futur et fin strictement postérieure au début.
    const past = await request(app)
      .post(`${API}/missions`)
      .set(as('ops'))
      .send({ requestPublicId, providerPublicId: 'U-DEV-PROV', amount: 200000, startDate: '2000-01-01', endDate: futureDate(3) });
    expect(past.status).toBe(422);
    expect(JSON.stringify(past.body)).toContain('date de début');

    const inverted = await request(app)
      .post(`${API}/missions`)
      .set(as('ops'))
      .send({ requestPublicId, providerPublicId: 'U-DEV-PROV', amount: 200000, startDate: futureDate(5), endDate: futureDate(5) });
    expect(inverted.status).toBe(422);
    expect(JSON.stringify(inverted.body)).toContain('strictement postérieure');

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
    const sent = await request(app)
      .post(`${API}/missions/${missionPublicId}/send-order`)
      .set(as('ops'))
      .send({ signatureName: 'Agent Appel Test' });
    expect(sent.status).toBe(200);

    const accepted = await request(app)
      .post(`${API}/missions/${missionPublicId}/respond`)
      .set(as('prov'))
      .send({ decision: 'accept', signatureName: 'Prestataire Démo', signatureImage: TINY_PNG });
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

    // Circuit de signature : v�rification, signature des op�rations puis validation financi�re.
    const verify = await request(app).post(`${API}/missions/${missionPublicId}/order/verify`).set(as('ops'));
    expect(verify.status).toBe(200);
    const opsSign = await request(app)
      .post(`${API}/missions/${missionPublicId}/order/ops-sign`)
      .set(as('ops'))
      .send({ signatureName: 'Jean Dupont', signatureImage: TINY_PNG });
    expect(opsSign.status).toBe(200);
    const financeValidate = await request(app)
      .post(`${API}/missions/${missionPublicId}/order/finance-validate`)
      .set(as('val'))
      .send({ decision: 'approve', signatureName: 'Responsable financier' });
    expect(financeValidate.status).toBe(200);
  });

  it('PDF de l ordre : signatures réelles (noms saisis + tracés) incorporées', async () => {
    const detail = await request(app).get(`${API}/missions/${missionPublicId}`).set(as('ops'));
    expect(detail.status).toBe(200);
    const order = detail.body.data.orders[detail.body.data.orders.length - 1];
    expect(order.agentSignerName).toBe('Agent Appel Test');
    expect(order.providerSignerName).toBe('Prestataire Démo');
    expect(order.providerSignatureImage).toMatch(/^data:image\/png;base64,/);
    expect(order.opsSignerName).toBe('Jean Dupont');
    expect(order.opsSignatureImage).toMatch(/^data:image\/png;base64,/);

    const pdf = await request(app).get(`${API}/missions/${missionPublicId}/order.pdf`).set(as('ops'));
    expect(pdf.status, JSON.stringify(pdf.body)).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.body.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // Les tracés sont réellement intégrés comme images dans le document.
    const raw = pdf.body.toString('latin1');
    const images = raw.match(/\/Subtype\s*\/Image/g) ?? [];
    expect(images.length).toBeGreaterThanOrEqual(2);

    // Les noms saisis apparaissent dans le contenu imprimé, jamais remplacés
    // par la mention « Ordre envoyé » (qui désigne une transmission).
    const content = pdfText(pdf.body);
    expect(content).toContain('Agent Appel Test');
    expect(content).toContain('Prestataire Démo');
    expect(content).toContain('Jean Dupont');
    expect(content).not.toContain('Ordre envoyé');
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
describe('6bis. Paiements clients : deux numéros officiels et modèle de reçu', () => {
  it('enregistre deux numéros distincts et refuse des numéros identiques', async () => {
    const saved = await request(app)
      .put(`${API}/payments/instructions`)
      .set(as('fin'))
      .send({
        mtnMoneyNumber: '+242 05 000 00 01',
        airtelMoneyNumber: '+242 06 000 00 02',
        instructions: 'Payez à l un des deux numéros officiels, puis transmettez la preuve.',
      });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.mtnMoneyNumber).toBe('+242 05 000 00 01');
    expect(saved.body.data.airtelMoneyNumber).toBe('+242 06 000 00 02');

    const identical = await request(app)
      .put(`${API}/payments/instructions`)
      .set(as('fin'))
      .send({ mtnMoneyNumber: '+242 06 000 00 02', airtelMoneyNumber: '+242 06 000 00 02' });
    expect(identical.status).toBe(422);
    expect(JSON.stringify(identical.body)).toContain('distincts');
  });

  it('modèle de reçu : PDF réel, QR code et téléchargement disponibles', async () => {
    const res = await request(app).get(`${API}/receipts/model/pdf`).set(as('fin'));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toContain('modele-recu-all-business.pdf');
    expect(res.body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    // Le QR code de vérification est une image réellement incorporée.
    expect((res.body.toString('latin1').match(/\/Subtype\s*\/Image/g) ?? []).length).toBeGreaterThanOrEqual(1);
    // Le document est bien identifié comme modèle, jamais comme un reçu émis.
    expect(pdfText(res.body)).toContain('MODÈLE DE REÇU');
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

  it('notifications : tout marquer comme lu puis corbeille (01/11)', async () => {
    // Garantir au moins une notification pour le client : insertion directe si la boîte est vide.
    const [clientRows] = (await pool.query('SELECT id FROM users WHERE email = ?', ['client@allbusiness.dev'])) as unknown as [
      { id: number }[],
      unknown,
    ];
    await pool.execute(
      "INSERT INTO notifications (user_id, event, channel, title, body, status) VALUES (?, 'suite.test', 'in_app', 'Test unread', 'Notification de test', 'sent')",
      [clientRows[0].id],
    );

    // Tout marquer comme lu.
    const markAll = await request(app).post(`${API}/notifications/read-all`).set(as('client'));
    expect(markAll.status).toBe(200);
    const all = await request(app).get(`${API}/notifications`).set(as('client'));
    expect(all.body.data.items.every((n: { status: string }) => n.status === 'delivered')).toBe(true);

    // La corbeille supprime UNE de MES notifications et elle disparaît de la liste.
    const before = all.body.data.items;
    const target = before[0];
    const del = await request(app).delete(`${API}/notifications/${target.id}`).set(as('client'));
    expect(del.status).toBe(200);
    expect(del.body.data.deleted).toBe(true);
    const after = await request(app).get(`${API}/notifications`).set(as('client'));
    expect(after.body.data.items.some((n: { id: number }) => n.id === target.id)).toBe(false);

    // Une notification inexistante ne se supprime pas (404).
    const other = await request(app).delete(`${API}/notifications/${(before[before.length - 1].id) + 99999}`).set(as('client'));
    expect(other.status).toBe(404);
  });
});

/* ------------------------------------------------------------------ */
describe('10. Messagerie SentDM — SMS, WhatsApp, RCS (§14)', () => {
  it('canal non configuré : l envoi est JOURNALISÉ et rien n est annoncé transmis', async () => {
    const cfg = await request(app).get(`${API}/messaging/config`).set(as('admin'));
    expect(cfg.status).toBe(200);
    expect(cfg.body.data.configured).toBe(false);
    expect(cfg.body.data.mode).toBe('log');
    expect(cfg.body.data.webhookConfigured).toBe(true);

    const send = await request(app)
      .post(`${API}/messaging/send`)
      .set(as('admin'))
      .send({ to: '+242061234567', channel: 'sms', templateName: 'test', sandbox: true });
    expect(send.status).toBe(201);
    expect(send.body.data.status).toBe('logged');
    expect(send.body.data.provider).toBe('log');
    expect(send.body.data.delivered).toBe(false);
    expect(send.body.data.providerMessageId).toBeNull();
    expect(send.body.data.note).toMatch(/rien n a été transmis/i);
  });

  it('formatage international et numéro invalide refusé (422)', async () => {
    const local = await request(app)
      .post(`${API}/messaging/send`)
      .set(as('admin'))
      .send({ to: '06 123 45 67', channel: 'whatsapp', templateName: 'test' });
    expect(local.status).toBe(201);
    expect(local.body.data.to).toBe('+24261234567');

    const bad = await request(app)
      .post(`${API}/messaging/send`)
      .set(as('admin'))
      .send({ to: 'abc', templateName: 'test' });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    // Sans modèle approuvé, aucun envoi n est tenté (règle SentDM : pas de texte libre).
    const noTemplate = await request(app)
      .post(`${API}/messaging/send`)
      .set(as('admin'))
      .send({ to: '+242061234567' });
    expect(noTemplate.status).toBe(422);
  });

  it('permissions : un client sans notification.manage est refusé (403)', async () => {
    const denied = await request(app)
      .post(`${API}/messaging/send`)
      .set(as('client'))
      .send({ to: '+242061234567', templateName: 'test' });
    expect(denied.status).toBe(403);

    const list = await request(app).get(`${API}/messaging/outbox`).set(as('client'));
    expect(list.status).toBe(403);
  });

  it('conformité : désabonnement (STOP) puis envoi suivant FILTRÉ', async () => {
    const add = await request(app)
      .post(`${API}/messaging/optouts`)
      .set(as('admin'))
      .send({ to: '+242069998877', channel: 'sms', reason: 'STOP reçu' });
    expect(add.status).toBe(201);

    const send = await request(app)
      .post(`${API}/messaging/send`)
      .set(as('admin'))
      .send({ to: '+242069998877', channel: 'sms', templateName: 'test' });
    expect(send.status).toBe(201);
    expect(send.body.data.status).toBe('filtered');
    expect(send.body.data.delivered).toBe(false);

    const opts = await request(app).get(`${API}/messaging/optouts`).set(as('admin'));
    expect(opts.status).toBe(200);
    expect(opts.body.data.some((o: { phone: string }) => o.phone === '+242069998877')).toBe(true);
  });

  it('webhook SentDM SIGNÉ : 503 sans secret, 401 sans/vide/mauvaise signature, 200 avec HMAC valide', async () => {
    const secret = process.env.SENT_DM_WEBHOOK_SECRET as string;
    const keyBytes = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
    const raw = JSON.stringify({
      field: 'message',
      event: 'message.delivered',
      payload: { message_id: 'SENT-TEST-0001', message_status: 'DELIVERED', channel: 'sms' },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const whId = 'wh-sentdm-test-1';
    const sign = (id: string, stamp: string, body: string) =>
      `v1,${createHmac('sha256', keyBytes).update(`${id}.${stamp}.${body}`).digest('base64')}`;
    const wh = `${API}/messaging/webhooks`;

    // 1. Sans secret configuré → fail-closed 503.
    const saved = process.env.SENT_DM_WEBHOOK_SECRET;
    delete process.env.SENT_DM_WEBHOOK_SECRET;
    const noSecret = await request(app).post(wh).set('Content-Type', 'application/json').send(raw);
    expect(noSecret.status).toBe(503);
    process.env.SENT_DM_WEBHOOK_SECRET = saved;

    // 2. Sans signature → 401.
    const missing = await request(app).post(wh).set('Content-Type', 'application/json').send(raw);
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('invalid_webhook_signature');

    // 3. Signature corrompue → 401.
    const bad = await request(app)
      .post(wh)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Id', whId)
      .set('X-Webhook-Timestamp', ts)
      .set('X-Webhook-Signature', 'v1,deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef')
      .send(raw);
    expect(bad.status).toBe(401);

    // 4. Signature calculée sur un AUTRE corps → 401.
    const cross = await request(app)
      .post(wh)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Id', whId)
      .set('X-Webhook-Timestamp', ts)
      .set('X-Webhook-Signature', sign(whId, ts, JSON.stringify({ evil: true })))
      .send(raw);
    expect(cross.status).toBe(401);

    // 5. Signature valide et fraîche → 200 (événement accepté).
    const good = await request(app)
      .post(wh)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Id', whId)
      .set('X-Webhook-Timestamp', ts)
      .set('X-Webhook-Signature', sign(whId, ts, raw))
      .send(raw);
    expect(good.status).toBe(200);
    expect(good.body.data.received).toBe(true);

    // 6. Horodatage périmé (> 5 min) → 401 (anti-rejeu).
    const staleTs = String(Math.floor(Date.now() / 1000) - 3600);
    const stale = await request(app)
      .post(wh)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Id', whId)
      .set('X-Webhook-Timestamp', staleTs)
      .set('X-Webhook-Signature', sign(whId, staleTs, raw))
      .send(raw);
    expect(stale.status).toBe(401);
  });

  it('livraison : le webhook met la boîte d envoi à jour, le statut reflète la preuve', async () => {
    const send = await request(app)
      .post(`${API}/messaging/send`)
      .set(as('admin'))
      .send({ to: '+242065554433', channel: 'rcs', templateName: 'test' });
    expect(send.status).toBe(201);
    const ref: string = send.body.data.publicId;

    // La boîte est consultable par l admin et refusée aux autres (permission).
    const list = await request(app).get(`${API}/messaging/outbox`).set(as('admin'));
    expect(list.status).toBe(200);
    expect(list.body.data.some((m: { publicId: string }) => m.publicId === ref)).toBe(true);

    // On simule l identifiant attribué par SentDM, puis la preuve de livraison signée.
    await pool.query(`UPDATE message_outbox SET provider = 'sentdm', provider_message_id = 'SENT-TEST-0001' WHERE public_id = ?`, [ref]);

    const secret = process.env.SENT_DM_WEBHOOK_SECRET as string;
    const keyBytes = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
    const raw = JSON.stringify({
      field: 'message',
      event: 'message.delivered',
      payload: { message_id: 'SENT-TEST-0001', message_status: 'DELIVERED', channel: 'rcs' },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const whId = 'wh-sentdm-test-2';
    const sig = `v1,${createHmac('sha256', keyBytes).update(`${whId}.${ts}.${raw}`).digest('base64')}`;
    const hook = await request(app)
      .post(`${API}/messaging/webhooks`)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Id', whId)
      .set('X-Webhook-Timestamp', ts)
      .set('X-Webhook-Signature', sig)
      .send(raw);
    expect(hook.status).toBe(200);
    expect(hook.body.data.updated).toBe(true);

    const status = await request(app).get(`${API}/messaging/outbox/${ref}/status`).set(as('admin'));
    expect(status.status).toBe(200);
    expect(status.body.data.status).toBe('delivered');
  });
/* ------------------------------------------------------------------ */
describe('16. Publications vendeurs : validation par l administrateur principal (29/10)', () => {
  it('une publication rest EN VÉRIFICATION : invisible pour les clients jusqu à approbation', async () => {
    // 1. Inscription d un vendeur via la route publique.
    const reg = await request(app)
      .post(`${API}/auth/register`)
      .send({ accountType: 'vendeur', firstName: 'Mama', lastName: 'Vendeuse', businessName: 'Boutique Mama', email: 'vendeur.test@allbusiness.dev', password: 'MotDePasse2026' });
    expect([201, 409]).toContain(reg.status);
    const vendeurLogin = await request(app)
      .post(`${API}/auth/login`)
      .send({ identifier: 'vendeur.test@allbusiness.dev', password: 'MotDePasse2026' });
    expect(vendeurLogin.status).toBe(200);
    tokens.vendeur = vendeurLogin.body.data.accessToken;

    // 2. Dépôt : le produit part en « pending_review », pas en « published ».
    const dep = await request(app)
      .post(`${API}/products`)
      .set(as('vendeur'))
      .send({ name: 'Ciment CPJ 42.5 — sac 50 kg', description: 'Conditionnement 50 kg, livraison Brazzaville.', priceFcfa: 7500 });
    expect(dep.status, JSON.stringify(dep.body)).toBe(201);
    expect(dep.body.data.status).toBe('pending_review');
    const productPublicId = dep.body.data.publicId as string;

    // 3. Le client ne voit PAS la publication tant qu elle n est pas approuvée.
    const catalogBefore = await request(app).get(`${API}/products`).set(as('client'));
    expect(catalogBefore.status).toBe(200);
    expect(catalogBefore.body.data.some((p: { publicId: string }) => p.publicId === productPublicId)).toBe(false);

    // 4. Rejet sans motif : refusé (R7 aligné).
    const noReason = await request(app)
      .post(`${API}/products/${productPublicId}/review`)
      .set(as('admin'))
      .send({ action: 'reject' });
    expect(noReason.status).toBe(422);

    // 5. Approbation par l administrateur principal.
    const approve = await request(app)
      .post(`${API}/products/${productPublicId}/review`)
      .set(as('admin'))
      .send({ action: 'approve' });
    expect(approve.status, JSON.stringify(approve.body)).toBe(200);
    expect(approve.body.data.status).toBe('published');

    // 6. Le client voit maintenant la publication (§7 : consultation par les clients).
    const catalogAfter = await request(app).get(`${API}/products`).set(as('client'));
    expect(catalogAfter.body.data.some((p: { publicId: string }) => p.publicId === productPublicId)).toBe(true);

    // 7. Une revue interdite pour un non-admin (permission product.review requise).
    const vendorFile = await request(app)
      .post(`${API}/products`)
      .set(as('vendeur'))
      .send({ name: 'Sac de riz parfumé 25 kg', description: 'Riz parfumé en sac de 25 kg.', priceFcfa: 18000 });
    expect(vendorFile.status).toBe(201);
    const forbidden = await request(app)
      .post(`${API}/products/${vendorFile.body.data.publicId}/review`)
      .set(as('client'))
      .send({ action: 'approve' });
    expect(forbidden.status).toBe(403);
  });
});

  it('message entrant « STOP » : désabonnement appliqué automatiquement', async () => {
    const secret = process.env.SENT_DM_WEBHOOK_SECRET as string;
    const keyBytes = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
    const raw = JSON.stringify({
      field: 'message',
      event: 'message.received',
      payload: { inbound_number: '+242067775544', text: 'STOP', channel: 'sms' },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const whId = 'wh-sentdm-test-3';

    const sig = `v1,${createHmac('sha256', keyBytes).update(`${whId}.${ts}.${raw}`).digest('base64')}`;
    const hook = await request(app)
      .post(`${API}/messaging/webhooks`)
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Id', whId)
      .set('X-Webhook-Timestamp', ts)
      .set('X-Webhook-Signature', sig)
      .send(raw);
    expect(hook.status).toBe(200);
    expect(hook.body.data.optedOut).toBe(true);

    const send = await request(app)
      .post(`${API}/messaging/send`)
      .set(as('admin'))
      .send({ to: '+242067775544', channel: 'sms', templateName: 'test' });
    expect(send.status).toBe(201);
    expect(send.body.data.status).toBe('filtered');
  });
});

/* ------------------------------------------------------------------ */
// PUBLICITÉ / Espace promotion (module du 03/11 — Cas 3) : la demande suit le
// parcours : dépôt → montant présenté → paiement Mobile Money SINULÉ « DÉMONSTRATION »
// → reçu PAY → validation par l'administrateur principal → publication → expiration.
describe('17. Publicité : soumission, paiement simulé, validation, publication (03/11)', () => {
  it('parcours complet d une publicité d entreprise', async () => {
    // 0. Scénario 2 (consigne du 06/11) : le vendeur demande l'accès publicitaire,
    //    l'agent compétent l'accorde ; sans cet accord, le dépôt est refusé (403).
    const denied = await request(app)
      .post(`${API}/ads`)
      .set(as('vendeur'))
      .send({ title: 'Sans accès', message: 'Cette annonce ne doit pas être acceptée.', adType: 'banner', durationDays: 7 });
    expect(denied.status).toBe(403);

    const accessRequest = await request(app)
      .post(`${API}/ads/access-request`)
      .set(as('vendeur'))
      .send({});
    expect([200, 201]).toContain(accessRequest.status);
    const accessId = accessRequest.body.data.publicId as string;

    const approveAccess = await request(app)
      .post(`${API}/ads/access-requests/${accessId}/review`)
      .set(as('admin'))
      .send({ action: 'approve' });
    expect(approveAccess.status, JSON.stringify(approveAccess.body)).toBe(200);

    // 1. Dépôt : le montant est calculé selon la grille (7 j → 10 000 FCFA).
    const submit = await request(app)
      .post(`${API}/ads`)
      .set(as('vendeur')) // un vendeur (grille seed du 03/11) sert ici d'annonceur de démonstration.
      .send({ title: 'Informatique Express — remise de rentrée', message: 'Ordinateurs et imprimantes à prix direct, livraison Brazzaville.', adType: 'banner', durationDays: 7 });
    expect(submit.status, JSON.stringify(submit.body)).toBe(201);
    const adId = submit.body.data.publicId as string;
    expect(submit.body.data.amountFcfa).toBe(10000);
    expect(submit.body.data.reference).toMatch(/^PUB-/);

    // 2. La publication n'est PAS visible tant que le dossier n'est pas payé. Le client la lis pour papier.
    const p0 = await request(app).get(`${API}/ads/published`);
    expect(p0.status).toBe(200);
    expect(p0.body.data.some((a: { publicId: string }) => a.publicId === adId)).toBe(false);

    // 3. Validation refusée avant paiement (état pending_payment).
    const earlyReview = await request(app)
      .post(`${API}/ads/${adId}/review`)
      .set(as('admin'))
      .send({ action: 'approve' });
    expect(earlyReview.status).toBe(409);

    // 4. Paiement SIMULÉ (aucun appel MTN/Airtel réel) → reçu PAY + référence SIMUL-*.
    const pay = await request(app)
      .post(`${API}/ads/${adId}/pay`)
      .set(as('vendeur'))
      .send({ method: 'MTN', phone: '+242069806468' });
    expect(pay.status, JSON.stringify(pay.body)).toBe(200);
    expect(pay.body.data.simulation).toBe(true);
    expect(pay.body.data.paymentReference).toMatch(/^SIMUL-MTN-/);
    expect(pay.body.data.receiptReference).toMatch(/^AB-PAY-/);

    // 5. Il passe en « awaiting_review » : l administrateur la voit dan sa file.
    const mine = await request(app).get(`${API}/ads`).set(as('vendeur'));
    expect(mine.status).toBe(200);
    const adMine = mine.body.data.find((a: { publicId: string }) => a.publicId === adId) ?? mine.body.data[0];
    expect(adMine.status).toBe('awaiting_review');

    // 6. Rejet sans motif refusé (motif obligatoire), puis publication par l admin.
    const noReason = await request(app)
      .post(`${API}/ads/${adId}/review`)
      .set(as('admin'))
      .send({ action: 'reject' });
    expect(noReason.status).toBe(422);

    const approve = await request(app)
      .post(`${API}/ads/${adId}/review`)
      .set(as('admin'))
      .send({ action: 'approve' });
    expect(approve.status, JSON.stringify(approve.body)).toBe(200);
    expect(approve.body.data.status).toBe('published');

    // 7. La bannière est maintenant VISIBLE sur la vitrine publique → expiration automatique.
    const p1 = await request(app).get(`${API}/ads/published`);
    const found = p1.body.data.find((a: { publicId: string }) => a.publicId === adId);
    expect(found).toBeDefined();
    expect(found.endsAt).toBeTruthy();

    // 8. Statistiques (permission ad.view_all) : le montant encaissé inclut la publicité.
    const stats = await request(app).get(`${API}/ads/stats`).set(as('admin'));
    expect(stats.status).toBe(200);
    expect(stats.body.data.published).toBeGreaterThan(0);

    // 9. Un compte SANS la permission deposit / valider ne peut rien faire (KYC agent → 403).
    const noAuth = await request(app)
      .post(`${API}/ads`)
      .set(as('kyc'))
      .send({ title: 'x', message: 'ytest', adType: 'banner', durationDays: 1 });
    expect(noAuth.status).toBe(403);
  });
});
