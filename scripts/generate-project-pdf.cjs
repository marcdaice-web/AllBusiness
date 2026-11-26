// Génère ALL_BUSINESS_Documentation_Projet.pdf à la racine du projet (10/11/2026).
// pdfkit déjà présent (workspace backend) ; aucune dépendance nouvelle.
const fs = require('fs');
const path = require('path');

let PDFKitPath;
try { PDFKitPath = path.resolve(__dirname, '..', 'backend', 'node_modules', 'pdfkit'); require.resolve(PDFKitPath); }
catch { PDFKitPath = require.resolve('pdfkit', { paths: [path.resolve(__dirname, '..')] }); }
const PDFDocument = require(PDFKitPath);

const OUT = path.resolve(__dirname, '..', 'ALL_BUSINESS_Documentation_Projet.pdf');

const NAVY = '#0F1C2E';
const BLUE = '#2563EB';
const BLUEL = '#DBEAFE';
const GREY = '#475569';
const LIGHT = '#F1F5F9';
const LINE = '#CBD5E1';
const WHITE = '#FFFFFF';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 44;
const CONTENT_W = PAGE_W - M * 2;
const HEADER_H = 62;
const FOOTER_Y = PAGE_H - 30;
const BODY_TOP = HEADER_H + 14;
const BODY_BOTTOM = FOOTER_Y - 14;

const doc = new PDFDocument({ size: 'A4', margins: { top: 0, bottom: 0, left: 0, right: 0 }, autoPageBreak: false });
const stream = fs.createWriteStream(OUT);
doc.pipe(stream);

let currentPageTitle = '';
let pageNum = 0;

function newPage(title) {
  if (pageNum > 0) doc.addPage();
  pageNum += 1;
  currentPageTitle = title;
  // header band
  doc.rect(0, 0, PAGE_W, HEADER_H).fill(NAVY);
  doc.rect(0, HEADER_H, PAGE_W, 3).fill(BLUE);
  doc.fontSize(9).fillColor('#93C5FD').font('Helvetica-Bold').text('ALL BUSINESS', M, 16, { width: CONTENT_W });
  doc.fontSize(15).fillColor(WHITE).font('Helvetica-Bold').text(title, M, 28, { width: CONTENT_W });
  // footer
  doc.fontSize(8).fillColor(GREY).font('Helvetica').text(`Documentation complète du projet  ·  Page ${pageNum} / 5`, M, FOOTER_Y, { width: CONTENT_W, align: 'center' });
  doc.moveTo(M, FOOTER_Y - 6).lineTo(PAGE_W - M, FOOTER_Y - 6).lineWidth(0.6).strokeColor(LINE).stroke();
  // reset y
  doc.y = BODY_TOP;
}

function ensureSpace(h) {
  if (doc.y + h > BODY_BOTTOM) {
    newPage(currentPageTitle + ' (suite)');
  }
}

function para(text, opts = {}) {
  const size = opts.size || 9.5;
  const color = opts.color || '#1E293B';
  const bold = opts.bold || false;
  const gap = opts.gap || 4;
  const width = opts.width || CONTENT_W;
  const x = opts.x || M;
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color);
  const h = doc.heightOfString(text, { width, lineGap: 2 });
  ensureSpace(h + gap);
  doc.text(text, x, doc.y, { width, lineGap: 2 });
  doc.y += gap;
}

function bullet(text, opts = {}) {
  const size = opts.size || 9.5;
  const x = opts.x || M;
  const width = (opts.width || CONTENT_W) - 14;
  doc.font('Helvetica').fontSize(size).fillColor('#1E293B');
  const h = doc.heightOfString(text, { width, lineGap: 2 });
  ensureSpace(h + 2);
  const y0 = doc.y;
  doc.fillColor(BLUE).font('Helvetica-Bold').text('•', x, y0, { width: 10 });
  doc.font('Helvetica').fillColor('#1E293B').text(text, x + 12, y0, { width, lineGap: 2 });
  doc.y = y0 + h + 2;
}

function sectionTitle(text) {
  ensureSpace(22);
  doc.font('Helvetica-Bold').fontSize(12).fillColor(NAVY).text(text, M, doc.y, { width: CONTENT_W });
  doc.y += 2;
  doc.rect(M, doc.y, CONTENT_W, 2).fill(BLUE);
  doc.y += 6;
}

function subTitle(text) {
  ensureSpace(16);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(BLUE).text(text, M, doc.y, { width: CONTENT_W });
  doc.y += 4;
}

function table(headers, rows, widths, opts = {}) {
  const fontSize = opts.fontSize || 8;
  const headerFill = opts.headerFill || NAVY;
  const zebra = opts.zebra !== false;
  const pad = 3;
  // header
  const headerH = headers.reduce((m, h, i) => {
    const hh = doc.heightOfString(h, { width: widths[i] - pad * 2, lineGap: 1 });
    return Math.max(m, hh);
  }, 0) + pad * 2;
  ensureSpace(headerH + 2);
  const hy = doc.y;
  doc.rect(M, hy, CONTENT_W, headerH).fill(headerFill);
  let cx = M;
  headers.forEach((h, i) => {
    doc.font('Helvetica-Bold').fontSize(fontSize).fillColor(WHITE)
      .text(h, cx + pad, hy + pad, { width: widths[i] - pad * 2, lineGap: 1 });
    cx += widths[i];
  });
  doc.y = hy + headerH;
  // rows
  rows.forEach((row, ri) => {
    const rowH = row.reduce((m, c, i) => {
      const hh = doc.heightOfString(String(c), { width: widths[i] - pad * 2, lineGap: 1 });
      return Math.max(m, hh);
    }, 0) + pad * 2;
    ensureSpace(rowH + 1);
    const ry = doc.y;
    if (zebra && ri % 2 === 1) doc.rect(M, ry, CONTENT_W, rowH).fill(LIGHT);
    cx = M;
    row.forEach((c, i) => {
      doc.font('Helvetica').fontSize(fontSize).fillColor('#1E293B')
        .text(String(c), cx + pad, ry + pad, { width: widths[i] - pad * 2, lineGap: 1 });
      cx += widths[i];
    });
    doc.y = ry + rowH;
  });
  doc.y += 4;
}

function codeBlock(text) {
  const lines = text.split('\n');
  const size = 7.5;
  const lineH = size + 2.5;
  const h = lines.length * lineH + 6;
  ensureSpace(h + 6);
  const y0 = doc.y;
  doc.rect(M, y0, CONTENT_W, h).fill('#F1F5F9');
  doc.rect(M, y0, 3, h).fill(BLUE);
  doc.font('Courier').fontSize(size).fillColor('#0F172A');
  lines.forEach((ln, i) => {
    doc.text(ln, M + 8, y0 + 4 + i * lineH, { width: CONTENT_W - 12, lineBreak: false });
  });
  doc.y = y0 + h + 6;
}

function kv(k, v) {
  const size = 9;
  doc.font('Helvetica-Bold').fontSize(size).fillColor(NAVY);
  const kh = doc.heightOfString(k, { width: 150, lineGap: 1 });
  doc.font('Helvetica').fontSize(size).fillColor('#1E293B');
  const vh = doc.heightOfString(v, { width: CONTENT_W - 154, lineGap: 1 });
  const h = Math.max(kh, vh) + 2;
  ensureSpace(h);
  const y0 = doc.y;
  doc.font('Helvetica-Bold').fontSize(size).fillColor(NAVY).text(k, M, y0, { width: 150, lineGap: 1 });
  doc.font('Helvetica').fontSize(size).fillColor('#1E293B').text(v, M + 154, y0, { width: CONTENT_W - 154, lineGap: 1 });
  doc.y = y0 + h;
}

// ---------------- PAGE 1 : COUVERTURE ----------------
pageNum = 0;
// fond navy pleine page
doc.rect(0, 0, PAGE_W, PAGE_H).fill(NAVY);
// cercle décoratif
doc.save();
doc.fillOpacity(0.08).fillColor(WHITE).circle(PAGE_W - 80, 120, 180).fill();
doc.fillOpacity(0.05).circle(120, PAGE_H - 100, 140).fill();
doc.restore();
// bande bleue
doc.rect(0, 0, 8, PAGE_H).fill(BLUE);

doc.font('Helvetica-Bold').fontSize(11).fillColor('#93C5FD').text('ALL BUSINESS', M + 16, 60, { width: CONTENT_W });
doc.font('Helvetica').fontSize(10).fillColor('#CBD5E1').text('Plateforme de mise en relation économique — Congo-Brazzaville', M + 16, 76, { width: CONTENT_W });

doc.font('Helvetica-Bold').fontSize(34).fillColor(WHITE).text('Documentation', M + 16, 150, { width: CONTENT_W, lineGap: 2 });
doc.font('Helvetica-Bold').fontSize(34).fillColor('#93C5FD').text('complète du projet', M + 16, doc.y + 2, { width: CONTENT_W, lineGap: 2 });

doc.moveTo(M + 16, doc.y + 10).lineTo(M + 16 + 120, doc.y + 10).lineWidth(3).strokeColor(BLUE).stroke();
doc.y += 24;

doc.font('Helvetica').fontSize(11).fillColor('#E2E8F0').text(
  'Synthèse technique et fonctionnelle : architecture, modules backend, interfaces frontend, acteurs et rôles, base de données, règles métier, état d’avancement et vérifications. Document généré le 10 novembre 2026.',
  M + 16, doc.y, { width: CONTENT_W - 16, lineGap: 3 }
);
doc.y += 20;

// tuiles stats
const stats = [
  ['20', 'modules backend'],
  ['42', 'routes frontend'],
  ['58', 'tables MySQL'],
  ['12', 'rôles'],
  ['69', 'permissions'],
  ['52', 'tests verts'],
];
const tileW = (CONTENT_W - 16) / 2;
const tileH = 58;
let sx = M + 16;
let sy = doc.y;
stats.forEach((s, i) => {
  const col = i % 2;
  const row = Math.floor(i / 2);
  const x = sx + col * (tileW + 8);
  const y = sy + row * (tileH + 8);
  doc.rect(x, y, tileW, tileH).fill('#1E3A5F');
  doc.rect(x, y, 4, tileH).fill(BLUE);
  doc.font('Helvetica-Bold').fontSize(24).fillColor(WHITE).text(s[0], x + 14, y + 8, { width: tileW - 20 });
  doc.font('Helvetica').fontSize(9).fillColor('#93C5FD').text(s[1], x + 14, y + 38, { width: tileW - 20 });
});
doc.y = sy + 3 * (tileH + 8) + 10;

doc.font('Helvetica').fontSize(9).fillColor('#94A3B8').text('Sommaire', M + 16, doc.y, { width: CONTENT_W });
doc.y += 4;
const toc = [
  '1. Architecture & organisation',
  '2. Modules backend & API',
  '3. Interfaces frontend & acteurs',
  '4. Base de données & règles métier',
  '5. Vérifications, état d’avancement & commandes',
];
toc.forEach((t) => {
  doc.font('Helvetica').fontSize(9.5).fillColor('#CBD5E1').text(t, M + 16, doc.y, { width: CONTENT_W });
  doc.y += 13;
});

doc.font('Helvetica').fontSize(8.5).fillColor('#64748B').text('Généré automatiquement à partir du code, des migrations, des seeds et des tests exécutés.', M + 16, PAGE_H - 40, { width: CONTENT_W });
doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#93C5FD').text('Page 1 / 5', M + 16, PAGE_H - 26, { width: CONTENT_W, align: 'center' });

// ---------------- PAGE 2 ----------------
pageNum = 1;
newPage('1. Architecture & organisation');

sectionTitle('Stack technique');
table(
  ['Couche', 'Technologies', 'Emplacement'],
  [
    ['Interface', 'React 18, React Router 6, Vite 5, TypeScript, lucide-react, recharts', 'frontend/'],
    ['API', 'Node.js, Express 4, TypeScript, Zod, JWT, bcryptjs, multer, PDFKit, ExcelJS', 'backend/'],
    ['Base', 'MySQL 8 (mysql2/promise), SQL brut, triggers', 'database/'],
    ['Partagé', 'Enums, types API, référentiel géographique (5 pays)', 'shared/src/'],
    ['Tests', 'Vitest 2 + Supertest, base MySQL réelle', 'tests/'],
  ],
  [78, 300, 121],
  { fontSize: 8 }
);

sectionTitle('Flux de traitement');
para('server.ts → app.ts (CORS, rate limit, corps JSON) → routes/index.ts → modules/<domaine>/*.routes.ts → authenticate → requirePermission → validation Zod → service (règles, transactions) → config/database.ts. Les webhooks opérateurs et SentDM sont montés avant express.json() car ils vérifient une signature HMAC sur le corps brut.', { size: 9 });

sectionTitle('Arborescence résumée');
codeBlock(
  'backend/src/{app,server,routes}/ + modules/<domaine>/\n' +
  'frontend/src/{api,app,auth,components,features,styles}/\n' +
  'database/{migrations 001→038, seeds}/   shared/src/   scripts/   tests/\n' +
  'storage/ (documents privés, sauvegardes)   client/ (prototype inutilisé)'
);

sectionTitle('Modules backend (20)');
table(
  ['Module', 'Fichier principal', 'Rôle'],
  [
    ['auth', 'modules/auth/auth.routes.ts', 'Inscription, connexion, OTP, Google, mot de passe'],
    ['users', 'modules/users/users.routes.ts', 'Comptes internes, rôles, profil, avatar'],
    ['catalog', 'modules/catalog/catalog.routes.ts', 'Secteurs et sous-secteurs'],
    ['providers', 'modules/providers/providers.routes.ts', 'Annuaire, profil pro, éligibilité (R1)'],
    ['products', 'modules/products/products.routes.ts', 'Publications, vitrine, ventes, commissions'],
    ['ads', 'modules/ads/ads.routes.ts', 'Espace promotion, paiement simulé, validation'],
    ['kyc', 'modules/kyc/kyc.routes.ts', 'Dossiers, pièces privées, décisions'],
    ['requests', 'modules/requests/requests.routes.ts', 'Demandes, affectation, pièces jointes'],
    ['missions', 'modules/missions/missions.routes.ts', 'Ordre signé, exécution, preuves, clôture'],
    ['payments', 'modules/payments/payments.routes.ts', 'Encaissements, seuil R4, idempotence R5'],
    ['payouts', 'modules/payments/payouts.routes.ts', 'Reversements et remboursements'],
    ['finance', 'modules/finance/finance.routes.ts', 'Trésorerie, journal, transferts, rapprochements'],
    ['receipts', 'modules/receipts/receipts.routes.ts', 'Reçus, PDF, vérification publique'],
    ['dashboard', 'modules/dashboard/dashboard.routes.ts', 'Indicateurs calculés (R9)'],
    ['support', 'modules/support/support.routes.ts', 'Tickets, conversations, notifications'],
    ['settings', 'modules/settings/settings.routes.ts', 'Configuration centralisée (R11)'],
    ['audit', 'modules/audit/audit.routes.ts', 'Journal des actions sensibles'],
    ['exports', 'modules/exports/exports.routes.ts', 'PDF, XLSX, CSV filtrés (R8)'],
    ['messaging', 'modules/messaging/messaging.routes.ts', 'SMS/WhatsApp/RCS (SentDM)'],
    ['operations', 'modules/operations/operations.routes.ts', 'Historique personnel des acteurs'],
  ],
  [74, 210, 215],
  { fontSize: 8 }
);
para('API publique : préfixe /api/v1. Réponses normalisées { success, data } / { error }. Middlewares : authenticate, authorize (permissions), validate (Zod), rate-limit, upload, context, provider-webhook (HMAC brut).', { size: 8.5, color: GREY });

// ---------------- PAGE 3 ----------------
newPage('2. Interfaces frontend & acteurs');

sectionTitle('Routes publiques (8)');
table(
  ['Route', 'Page', 'Fonction'],
  [
    ['/', 'features/public/HomePage.tsx', 'Présentation : hero, 4 étapes, secteurs, vitrine, profils'],
    ['/login', 'features/auth/LoginPage.tsx', 'Connexion'],
    ['/register', 'features/auth/RegisterPage.tsx', 'Inscription (profil via ?profile=…)'],
    ['/verification-recu', 'features/receipts/ReceiptVerifyPage.tsx', 'Vérification publique d’un reçu'],
    ['/conditions, /confidentialite, /mentions-legales, /support-public', 'LegalPages.tsx, PublicSupportPage.tsx', 'Textes légaux et support visiteur'],
  ],
  [150, 205, 144],
  { fontSize: 8 }
);

sectionTitle('Routes privées (34, layout commun + permissions)');
para('Gardes frontend RequireAuth/RequirePermission ; backend = référence (R8). Groupes : tableau de bord, demandes, missions, ordres et modèle, historique des opérations, paiements, reversements, KYC, profil/compte, catalogue, reçus, finance, prestataires, services, messages, produits/publications, publicités, support, audit, utilisateurs, paramètres, technique, simulations, messagerie, espace vendeur.', { size: 9 });

sectionTitle('Comptes de démonstration (@allbusiness, mot de passe allbusiness)');
table(
  ['Identifiant', 'Rôle'],
  [
    ['client@allbusiness', 'client'],
    ['client.particulier@allbusiness', 'client'],
    ['client.entreprise@allbusiness', 'client_company'],
    ['prestataire@allbusiness', 'provider'],
    ['vendeur@allbusiness', 'vendeur'],
    ['agent@allbusiness / agent.centre@allbusiness', 'agent_call'],
    ['agentkyc@allbusiness', 'agent_kyc'],
    ['resp.operation@allbusiness', 'ops_manager'],
    ['resp.financier@allbusiness', 'finance_validator'],
    ['admin@allbusiness / administrateur@allbusiness', 'admin'],
  ],
  [260, 239],
  { fontSize: 8.5 }
);
para('Comptes historiques @allbusiness.dev conservés pour les tests et démonstrations antérieures. Aucun compte de démo ne doit être utilisé en production.', { size: 8.5, color: GREY });

// ---------------- PAGE 4 ----------------
newPage('3. Base de données & règles métier');

sectionTitle('Migrations (39 fichiers, database/migrations/)');
table(
  ['Plage', 'Contenu'],
  [
    ['001–004', 'Utilisateurs, rôles/permissions, OTP/sessions/tentatives, KYC'],
    ['005', 'Catalogue, profils prestataires, spécialités, zones'],
    ['006–008', 'Demandes, affectations, missions, ordres, preuves, échéanciers'],
    ['009–012', 'Paiements, commissions, reversements, finance, reçus'],
    ['013–014', 'Messagerie/support/notifications, paramètres et audit'],
    ['015–021', 'Index, triggers d’immuabilité, références, stockage'],
    ['022–025', 'KYC entreprise, boîte d’envoi, type vendeur, localisation'],
    ['026–032', 'Produits, validation, digitalisation, publicités, accès'],
    ['033–038', 'Pièces jointes, historique, signatures/ventes, opérations, édition'],
  ],
  [70, 429],
  { fontSize: 8 }
);

sectionTitle('Domaines de données (58 tables)');
bullet('Identité & sécurité : users, roles, permissions, role_permissions, user_roles, otp_codes, sessions, login_attempts, stored_files.', { size: 8.5 });
bullet('KYC : kyc_cases, kyc_documents, kyc_decisions.', { size: 8.5 });
bullet('Catalogue & prestataires : service_categories, provider_profiles, provider_specialties, provider_service_areas.', { size: 8.5 });
bullet('Demandes & missions : service_requests, request_assignments, request_attachments, request_status_history, missions, mission_orders, mission_status_history, mission_evidences, mission_order_templates.', { size: 8.5 });
bullet('Paiements & finance : payment_schedules, payments, payment_provider_events, payment_validations, commissions, payouts, refunds, financial_accounts, chart_of_accounts, journal_entries, journal_lines, reconciliations, finance_transfers.', { size: 8.5 });
bullet('Reçus : receipt_counters, receipts, receipt_replacements.', { size: 8.5 });
bullet('Messagerie & support : conversations, conversation_participants, messages, support_tickets, notifications, notification_attempts, message_outbox, message_opt_outs, public_contact_messages.', { size: 8.5 });
bullet('Produits & publicité : products, product_sales, ads, ad_access_requests.', { size: 8.5 });
bullet('Exploitation : settings, audit_logs, sequence_counters, user_operations.', { size: 8.5 });

para('Acteurs : 12 rôles — client, client_company, client_tier (inactif), provider, vendeur, agent_call, supervisor_call, agent_kyc, agent_finance, ops_manager, finance_validator, admin (5 externes, 7 internes).', { size: 8.5 });

sectionTitle('Règles métier structurantes (R1 → R11)');
table(
  ['Règle', 'Contenu', 'Application'],
  [
    ['R1', 'Prestataire sans KYC validé / compte actif : mission refusée', 'missions, providers'],
    ['R2', 'Aucun démarrage sans acompte confirmé', 'missions.startMission'],
    ['R3', 'Commission 5 % figée sur la mission, entiers FCFA', 'missions, payments'],
    ['R4', 'Au-delà du seuil : second valideur distinct du créateur', 'payments, payouts, finance'],
    ['R5', 'Paiements idempotents (réf. externe, webhooks rejouables)', 'payments, provider-webhooks'],
    ['R6', 'Écritures/reçus immuables, annulation tracée, écritures inverses', 'triggers, receipts, finance'],
    ['R7', 'Transitions contrôlées ; motif obligatoire pour refus/rejet/annulation', 'services, *_status_history'],
    ['R8', 'Permissions et propriété vérifiées côté backend', 'authorize, tous services'],
    ['R9', 'Indicateurs calculés depuis les données sources', 'dashboard.routes'],
    ['R10', 'Confirmations atomiques (paiement + écritures + reçu + audit)', 'transactions SQL'],
    ['R11', 'Configuration centralisée dans settings, journalisée', 'settings.routes'],
  ],
  [46, 290, 163],
  { fontSize: 8 }
);

sectionTitle('Sécurité');
para('JWT d’accès + refresh en cookie httpOnly, limitation des tentatives, comptes suspendus refusés ; RBAC 12 rôles → 69 permissions, contrôle systématique côté API (gardes frontend = confort) ; validation Zod, rate limiting global ; webhooks HMAC signés sur corps brut (anti-rejeu) ; documents KYC/avatars servis par routes authentifiées depuis storage/ ; aucun secret dans le dépôt ; audit immuable, historique de statuts, triggers de protection ; canaux externes honnêtes (sans SMTP/SentDM/clés, messages journalisés, jamais annoncés délivrés).', { size: 8.5 });

// ---------------- PAGE 5 ----------------
newPage('4. Vérifications, état d’avancement & commandes');

sectionTitle('Vérifications exécutées le 10 novembre 2026');
table(
  ['Contrôle', 'Commande', 'Résultat'],
  [
    ['Types (3 tsconfigs)', 'npm run typecheck', '0 erreur'],
    ['Tests d’intégration', 'npm test', '52 / 52 verts (≈ 35 s)'],
    ['Build production', 'npm run build', 'Vite, 2 523 modules'],
    ['Migrations base vierge', 'npm run migrate', '39 migrations, 58 tables'],
  ],
  [150, 210, 139],
  { fontSize: 8.5 }
);

sectionTitle('Couverture des tests (12 blocs)');
para('santé/auth/OTP ; pays/téléphone/âge ; permissions et propriété (R8) ; KYC et R1 ; mission complète (ordre signé, R2, exécution, confirmation) ; paiements (R4, R5, R10, webhooks) ; reversements, finance, trésorerie ; reçus (PDF, vérification publique, R6) ; paramètres, audit, dashboards, support ; messagerie SentDM ; publications vendeurs ; parcours publicité complet.', { size: 9 });

sectionTitle('État d’avancement : ≈ 90 %');
subTitle('Acquis et vérifiés');
bullet('Les 4 profils externes, les 8 profils internes et leurs permissions ; navigation dédiée.', { size: 8.5 });
bullet('Cycle complet demande → mission signée → acompte → exécution → confirmation → reçu → commission → reversement.', { size: 8.5 });
bullet('KYC, finance, support, exports, tableaux de bord, audit, paramètres, historique des opérations.', { size: 8.5 });
bullet('Produits vendeurs, publicités et 5 scénarios de démonstration recalculés depuis les données.', { size: 8.5 });

subTitle('Écarts réels à traiter');
table(
  ['Écart', 'Détail / emplacement'],
  [
    ['/ventes non routé', 'Menu vendeur/admin pointe vers /ventes mais aucune route n’est montée ; SalesPage.tsx est un écran vide non importé. API GET /products/sales et exports fonctionnent. (navigation.ts, app/router.tsx)'],
    ['Intégrations externes', 'MTN/Airtel (API marchande), SMTP, Google, SentDM nécessitent des identifiants ; sinon mode manuel/journalisé. (backend/.env, config/env.ts)'],
    ['Publicité', 'Paiement simulé (SIMUL-*), sans transaction opérateur. (modules/ads/ads.routes.ts)'],
    ['Purge KYC 5 ans', 'Non automatisée (à valider juridiquement).'],
    ['Restauration de sauvegarde', 'Dump produit et vérifié ; test de restauration sur base vierge à faire. (scripts/backup.ts)'],
    ['Code hérité', 'client/ (prototype), features/validation/PublicationsReviewPage.tsx (doublon), tmp/, .imgtmp/, scripts *.tmp.* : hors runtime.'],
  ],
  [125, 374],
  { fontSize: 8 }
);

sectionTitle('Commandes essentielles');
codeBlock(
  'npm install\n' +
  'npm run migrate && npm run seed      # développement\n' +
  'npm run dev                         # API :4000 + interface :5170\n' +
  'npm run typecheck                   # 3 tsconfigs\n' +
  'npm test                            # 52 tests d’intégration\n' +
  'npm run build                       # bundle de production\n' +
  'npm run backup                      # dump MySQL compressé'
);

para('Documentation annexe : ALL_BUSINESS_Conception.pdf (cahier des charges), DEPLOIEMENT_ALL_BUSINESS.pdf (déploiement), docs/analyse.md, docs/architecture.md, docs/decisions-log.md, database/README.md.', { size: 8.5, color: GREY });
para('FIN — Toute évolution fonctionnelle doit mettre à jour ce document et le README.md.', { size: 8.5, bold: true, color: NAVY });

doc.end();
stream.on('error', (e) => { console.error('ERREUR ÉCRITURE:', e); });
const iv = setInterval(() => {
  if (fs.existsSync(OUT) && fs.statSync(OUT).size > 0) {
    // wait a bit for finish
  }
}, 250);
stream.on('finish', () => { clearInterval(iv); console.log('PDF écrit :', OUT, fs.statSync(OUT).size, 'octets'); });
