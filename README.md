# ALL BUSINESS

**Plateforme de mise en relation économique — Congo-Brazzaville, FCFA.**

ALL BUSINESS met en relation des clients (particuliers, entreprises), des prestataires de services
et des vendeurs de produits. La plateforme encadre chaque dossier de bout en bout : demande,
qualification par un agent, ordre de mission versionné et signé, acompte bloquant, exécution,
preuves, confirmation client, paiements traçés, reçus vérifiables et reversements.

> **Documentation de référence** : `ALL_BUSINESS_Conception.pdf` / `.txt` (cahier des charges) et
> `ALL_BUSINESS_Documentation_Projet.pdf` (synthèse complète de 5 pages, à la racine).
> Audit et vérifications de ce README : **10 novembre 2026**.

---

## Sommaire

1. [Vue d'ensemble](#1-vue-densemble)
2. [Stack technique](#2-stack-technique)
3. [Organisation des fichiers](#3-organisation-des-fichiers)
4. [Démarrage rapide](#4-démarrage-rapide)
5. [Backend : modules et API](#5-backend--modules-et-api)
6. [Frontend : interfaces et routes](#6-frontend--interfaces-et-routes)
7. [Acteurs, rôles et navigation](#7-acteurs-rôles-et-navigation)
8. [Base de données](#8-base-de-données)
9. [Règles métier et sécurité](#9-règles-métier-et-sécurité)
10. [Fonctionnalités par domaine](#10-fonctionnalités-par-domaine)
11. [Vérifications et tests](#11-vérifications-et-tests)
12. [État d'avancement et écarts connus](#12-état-davancement-et-écarts-connus)
13. [Exploitation et dépannage](#13-exploitation-et-dépannage)

---

## 1. Vue d'ensemble

| Élément | Réalité du dépôt |
|---|---|
| Nature | Monorepo npm (workspaces `backend`, `frontend`, `shared`) |
| API | Express + TypeScript, préfixe `/api/v1`, 20 modules métier |
| Interface | React 18 + TypeScript + Vite, 42 routes (8 publiques, 34 privées) |
| Base | MySQL 8 — 39 migrations, **58 tables** |
| Habilitations | **12 rôles**, **69 permissions** unitaires |
| Tests | **52 tests d'intégration** (MySQL réel + Supertest), 12 blocs |
| Comptes de démo | 12 comptes `@allbusiness`, mot de passe commun `allbusiness` |
| Langue / devise | Français, FCFA (BIGINT, calculs entiers côté serveur) |

### Ce que fait la plateforme

- **Visiteur** : page de présentation (hero, 4 étapes, secteurs, vitrine des annonces, 4 profils),
  inscription par profil, connexion, pages légales, support public, vérification d'un reçu.
- **Client** : création et suivi de demandes, missions, ordres de mission, KYC, paiements, reçus,
  annuaire des prestataires, marché des produits, messagerie et réclamations.
- **Prestataire** : profil professionnel et spécialités, missions reçues, acceptation/refus signés,
  démarrage, preuves, fin, paiements, reversements, reçus.
- **Vendeur** : publications produits soumises à validation, ventes et commissions, espace
  promotion (publicités), reçus et messagerie.
- **Acteurs internes** : centre d'appels, superviseur, agent KYC, agent financier, responsable des
  opérations, responsable financier (second valideur), administrateur principal.

---

## 2. Stack technique

| Couche | Technologies | Emplacement |
|---|---|---|
| Interface | React 18.3, React Router 6.28, Vite 5.4, TypeScript 5.7, lucide-react, recharts | `frontend/` |
| API | Node.js, Express 4.21, TypeScript, Zod, JWT, bcryptjs, multer, nodemailer, PDFKit, ExcelJS | `backend/` |
| Base | MySQL 8 (`mysql2/promise`), SQL brut (migrations, triggers, contraintes) | `database/` |
| Types partagés | Enums comptes/statuts, types API, référentiel géographique (5 pays) | `shared/src/` |
| Tests | Vitest 2.1 + Supertest, base `all_business_test` recréée à chaque exécution | `tests/` |
| Outils | npm workspaces, `tsx`, Playwright (scripts de contrôle visuel hors suite) | racine |

**Ports de développement** : API `http://localhost:4000`, interface `http://localhost:5170`
(Vite proxy `/api` → `127.0.0.1:4000`, accessible depuis un téléphone du même réseau).

---

## 3. Organisation des fichiers

```
Projet_All_Business/
├── backend/                     API REST Express + TypeScript
│   ├── src/app.ts               middlewares globaux, webhooks AVANT express.json()
│   ├── src/server.ts            démarrage + arrêt propre
│   ├── src/routes/index.ts      montage des 20 modules sous /api/v1
│   ├── src/config/              env.ts (Zod), database.ts (pool MySQL)
│   ├── src/common/              erreurs, middlewares, utilitaires (audit, mail, money, settings…)
│   └── src/modules/             un dossier par domaine (routes/service/pdf/schema)
├── frontend/                    Interface React + Vite
│   ├── index.html               point d'entrée HTML, aucune police distante
│   ├── public/img/              photos des profils, visuels promotion, produits
│   └── src/
│       ├── main.tsx             racine React + thème + CSS global
│       ├── App.tsx              branchement du routeur
│       ├── api/                 client HTTP centralisé + endpoints typés
│       ├── app/router.tsx       toutes les routes publiques et privées
│       ├── app/guards.tsx       RequireAuth / RequirePermission
│       ├── app/navigation.ts    menus par acteur (rôles + permissions)
│       ├── auth/AuthContext.tsx session, rôles, permissions
│       ├── components/          layout (ClientLayout), UI, graphiques, textes légaux
│       ├── features/            20 dossiers fonctionnels (pages + CSS)
│       └── styles/              global.css, theme.ts (clair/sombre/système)
├── database/
│   ├── migrations/              001 → 038 (39 fichiers, deux 011 distincts)
│   ├── seeds/                   rôles, permissions, catalogue, paramètres, comptes, scénarios
│   └── README.md                description du schéma
├── shared/src/                  enums, types, géo/référentiels partagés
├── scripts/                     migrate.ts, seed.ts, dev.mjs, backup.ts
├── tests/                       integration.test.ts (52 tests) + setup MySQL
├── docs/                        analyse.md, architecture.md, decisions-log.md
├── storage/                     documents privés et sauvegardes (`backups/`)
├── client/                      ancien prototype d'espace client (3 fichiers, non utilisé)
├── Images/, tmp/, .imgtmp/      ressources et scripts de travail (hors runtime)
├── ALL_BUSINESS_Conception.pdf  cahier des charges
├── ALL_BUSINESS_Documentation_Projet.pdf   documentation de synthèse (5 pages)
└── package.json                 workspaces et commandes racine
```

### Fichiers à connaître en priorité

| Besoin | Fichier |
|---|---|
| Comprendre une route de l'API | `backend/src/routes/index.ts` puis `backend/src/modules/<domaine>/*.routes.ts` |
| Comprendre une règle métier | `backend/src/modules/<domaine>/*.service.ts` |
| Ajouter une page privée | `frontend/src/features/...` + `frontend/src/app/router.tsx` |
| Modifier un menu d'acteur | `frontend/src/app/navigation.ts` |
| Ajouter/changer un appel API | `frontend/src/api/endpoints.ts` |
| Changer le thème global | `frontend/src/styles/theme.ts`, `frontend/src/styles/global.css` |
| Modifier la page publique | `frontend/src/features/public/HomePage.tsx` + `public.css` |
| Ajouter une table/colonne | `database/migrations/` (nouveau numéro) puis `npm run migrate` |

---

## 4. Démarrage rapide

### Prérequis

Node.js ≥ 18, MySQL 8 sur `127.0.0.1:3306`, puis :

```bash
cp .env.example backend/.env       # renseigner DB_USER / DB_PASSWORD / secrets
npm install
npm run migrate && npm run seed
npm run dev                        # API :4000 + interface :5170
```

### Commandes

| Objectif | Commande |
|---|---|
| Installer | `npm install` |
| Créer/mettre à jour la base | `npm run migrate` |
| Charger les données de démonstration | `npm run seed` |
| Lancer API + interface | `npm run dev` |
| Lancer séparément | `npm run dev:backend` / `npm run dev:frontend` |
| Vérifier les types (3 tsconfigs) | `npm run typecheck` |
| Tests d'intégration (MySQL requis) | `npm test` |
| Build de production | `npm run build` |
| Sauvegarde MySQL compressée | `npm run backup` → `storage/backups/` |

### URLs utiles

- Interface : `http://localhost:5170`
- Santé de l'API : `http://127.0.0.1:4000/api/v1/health`
- Réseau local (téléphone) : adresse « Network » affichée par Vite, proxy `/api` inclus.

---

## 5. Backend : modules et API

**Chaîne de traitement** : `server.ts` → `app.ts` (CORS, rate limit, corps JSON) → `routes/index.ts`
→ `modules/<domaine>/<domaine>.routes.ts` → middleware `authenticate` → `requirePermission` →
validation Zod → service (règles, transactions) → `config/database.ts`.

Réponses normalisées : `{ success: true, data }` (avec `meta` pour les listes) et
`{ error: { code, message, details? } }`. Les webhooks opérateurs et SentDM sont montés **avant**
`express.json()` car ils vérifient une signature HMAC sur le corps brut.

| Module | Fichier principal | Routes montées sous `/api/v1` | Rôle fonctionnel |
|---|---|---|---|
| Santé | `routes/health.routes.ts` | `GET /health` | État API + base |
| Auth | `modules/auth/auth.routes.ts` | `/auth/register`, `/login`, `/me`, `/refresh`, `/logout`, `/verify-otp`, `/password/forgot`, `/password/change`, `/google`, `/google/config` | Inscription, connexion, OTP, Google, mot de passe |
| Utilisateurs | `modules/users/users.routes.ts` | `/users`, `/users/me`, avatar, e-mail, `/:publicId/roles`, `/:publicId/status`, `/:publicId/nominate-admin`, `/roles`, `/roles/permissions` | Comptes internes, rôles, profil, photo, statut |
| Catalogue | `modules/catalog/catalog.routes.ts` | `/categories` (GET, POST, PATCH) | Secteurs et sous-secteurs |
| Prestataires | `modules/providers/providers.routes.ts` | `/providers`, `/providers/me`, `/:publicId`, `/:publicId/eligibility` | Annuaire, profil pro, éligibilité (R1) |
| Produits | `modules/products/products.routes.ts` | `/products`, `/products/public`, `/products/image`, `/products/images/:id`, `/:publicId/review`, `/:publicId/contact`, `/products/sales`, `/:publicId/sales` | Publications vendeurs, vitrine, ventes, commissions |
| Publicité | `modules/ads/ads.routes.ts` | `/ads`, `/ads/published`, `/ads/access`, `access-request(s)`, `/:publicId/pay`, `/:publicId/review`, `/ads/stats` | Espace promotion, paiement simulé, validation, publication |
| KYC | `modules/kyc/kyc.routes.ts` | `/kyc/submit`, `/me`, `/queue`, `/cases/:id`, `/cases/:id/decision`, `/documents`, `/files/:id` | Dossiers, pièces privées, décisions motivées |
| Demandes | `modules/requests/requests.routes.ts` | `/requests`, `/:id`, `/:id/assign`, `/:id/status`, `/:id/attachments`, `/:id/history` | Demande, affectation, pièces jointes, historique |
| Missions | `modules/missions/missions.routes.ts` | `/missions`, `/orders`, `/order-template` (+ Word), `/:id/order.pdf`, `send-order`, `respond`, `start`, `evidences`, `end`, `confirm`, `status` | Ordre versionné/signé, exécution, preuves, clôture |
| Paiements | `modules/payments/payments.routes.ts` | `/payments`, `/:id`, `/:id/validate`, `/:id/confirm`, `/:id/fail`, `/provider-events`, webhooks signés | Encaissements, seuil R4, idempotence R5 |
| Reversements | `modules/payments/payouts.routes.ts` | `/payouts`, `/:id/validate`, `/:id/pay`, `/:id/fail`, `/payouts/refunds…` | Reversements et remboursements |
| Finance | `modules/finance/finance.routes.ts` | `/finance/treasury`, `/journal`, `/transfers`, `/transfers/:id/validate`, `/execute`, `/reconciliations`, `/indicators` | Trésorerie, journal, transferts, rapprochements |
| Reçus | `modules/receipts/receipts.routes.ts` | `/receipts`, `/:reference`, `/:reference/pdf`, `/:reference/cancel`, `/verify/:reference` | 5 types de reçus, PDF, vérification publique |
| Tableaux de bord | `modules/dashboard/dashboard.routes.ts` | `/dashboard/operational`, `/dashboard/financial` | Indicateurs calculés (R9) |
| Support | `modules/support/support.routes.ts` | `/support/tickets`, `/support/conversations`, messages, notifications (`/notifications`, `read-all`, `delivered`, corbeille) | Réclamations, messagerie, notifications |
| Contact public | `modules/support/public-contact.routes.ts` | `POST /public-contact` | Message visiteur (API conservée, sans formulaire d'accueil) |
| Paramètres | `modules/settings/settings.routes.ts` | `/settings`, `PATCH /settings/:key` | Configuration centralisée (R11) |
| Audit | `modules/audit/audit.routes.ts` | `GET /audit` | Journal des actions sensibles |
| Exports | `modules/exports/exports.routes.ts` | `/exports/{requests,mssions,paiements,journal,audit,ventes}.{pdf,xlsx,csv}` | Exports filtrés par permissions (R8) |
| Messagerie | `modules/messaging/messaging.routes.ts` | `/messaging/{config,templates,outbox,send,optouts,health}`, webhook signé | SMS/WhatsApp/RCS (SentDM), boîte d'envoi |
| Opérations | `modules/operations/operations.routes.ts` | `/operations`, `/operations/pdf` | Historique personnel des acteurs internes (jour/mois/tout) |
| Simulations | `modules/simulations/simulations.routes.ts` | `GET /simulations` | État recalculé des 5 scénarios de démonstration |

### Middlewares et utilitaires

`backend/src/common/middlewares/` : `authenticate` (JWT + compte actif), `authorize`
(permissions), `validate` (Zod), `rate-limit`, `upload` (multer), `error-handler`, `context`
(request id), `provider-webhook` (HMAC brut).
`backend/src/common/utils/` : `audit`, `logger`, `mailer`, `money` (entiers FCFA), `security`,
`settings`, `notifications`, `reference-generator`, `normalize`.

---

## 6. Frontend : interfaces et routes

### Socle

- `src/main.tsx` : montage React, import de `styles/theme` (applique `data-theme` avant le rendu),
  `ui.css` et `global.css`.
- `src/api/client.ts` : `fetch` centralisé, jeton Bearer, `ApiError`, téléchargements PDF/Excel.
- `src/api/endpoints.ts` : contrats typés de toute l'API (21 groupes `*Api`).
- `src/auth/AuthContext.tsx` : session, rôles, permissions ; `guards.tsx` protège les routes.
- `src/components/layout/ClientLayout.tsx` : barre latérale (groupes, repli, tiroir mobile),
  notification, avatar, menu compte, bascule de thème.
- `src/app/navigation.ts` : navigation **par acteur**, filtrée par permissions.

### Routes publiques (8)

| Route | Page |
|---|---|
| `/` | `features/public/HomePage.tsx` — présentation (hero, 4 étapes, secteurs, vitrine, profils, footer, thème) |
| `/login` | `features/auth/LoginPage.tsx` |
| `/register` | `features/auth/RegisterPage.tsx` (profil verrouillé via `?profile=individual\|provider\|company\|vendeur`) |
| `/verification-recu` | `features/receipts/ReceiptVerifyPage.tsx` |
| `/conditions` | `features/public/LegalPages.tsx` |
| `/confidentialite` | `features/public/LegalPages.tsx` |
| `/mentions-legales` | `features/public/LegalPages.tsx` |
| `/support-public` | `features/public/PublicSupportPage.tsx` |

### Routes privées (34, layout commun + permissions)

| Route | Page | Permission principale |
|---|---|---|
| `/dashboard` | `features/dashboard/DashboardPage.tsx` | dashboard.operational / financial |
| `/demandes`, `/demandes/:id` | `features/requests/*` | request.* |
| `/missions`, `/missions/:id` | `features/missions/*` | mission.view_* |
| `/ordres-mission` | `MissionOrdersPage.tsx` | mission.view_own / all |
| `/modele-ordre-mission` | `MissionTemplatePage.tsx` | mission.manage_template |
| `/historique-operations` | `features/operations/OperationsHistoryPage.tsx` | authentifié |
| `/paiements` | `features/payments/PaymentsPage.tsx` | payment.* |
| `/reversements` | `features/payments/PayoutsPage.tsx` | payout.* |
| `/kyc` | `features/kyc/KycPage.tsx` | kyc.submit / view_queue / review |
| `/profil` | `features/profile/ProfilePage.tsx` | authentifié |
| `/parametres-compte` | `features/settings/AccountSettingsPage.tsx` | authentifié |
| `/catalogue` | `features/admin/CatalogPage.tsx` | catalog.admin |
| `/recus` | `features/receipts/ReceiptsPage.tsx` | authentifié (portée serveur) |
| `/finance` | `features/finance/FinancePage.tsx` | finance.balances |
| `/prestataires` | `features/providers/ProvidersListPage.tsx` | provider.search / view_all |
| `/services` | `features/services/ServicesPage.tsx` | authentifié |
| `/messages` | `features/messages/MessagesPage.tsx` | message.participate (portée serveur) |
| `/produits` | `features/products/ProductsCatalogPage.tsx` | authentifié |
| `/mes-produits` | `features/products/MyProductsPage.tsx` | product.manage_own |
| `/publications` | `features/products/PublicationsReviewPage.tsx` | product.review |
| `/publicites` | `features/vendeur/PublicitePage.tsx` | ad.manage_own / view_all / review |
| `/support` | `features/dashboard/SupportPage.tsx` | ticket.* |
| `/audit` | `features/audit/AuditPage.tsx` | audit.view |
| `/utilisateur` | `features/admin/UsersPage.tsx` | users.manage |
| `/parametres` | `features/admin/SettingsPage.tsx` | settings.manage |
| `/technique` | `features/admin/SystemPage.tsx` | settings.manage |
| `/simulations` | `features/admin/SimulationsPage.tsx` | users.manage |
| `/messagerie` | `features/messaging/MessagingPage.tsx` | notification.manage |
| `/vendeur`, `/vendeur/products`, `/vendeur/zones`, `/vendeur/profile` | `features/vendeur/VendeurRoutes` | product.manage_own (portée serveur) |

> Les permissions affichées sont celles des gardes d'interface. **Le backend reste la référence**
> (R8) : chaque route API revérifie permission, propriété de la ressource et règles métier.

### Page de présentation (restaurée le 10/11/2026)

`HomePage.tsx` reproduit l'ancienne présentation observée sur les captures : en-tête avec burger
mobile et bascule clair/sombre, hero « ALL BUSINESS », 4 étapes « Comment ça marche », phrase
« Secteur d'activité », vitrine « Espace promotion » (4 colonnes défilantes, 2 sur mobile),
4 cartes profils, pied de page et bouton flottant de retour en haut. Les styles sont dans
`public.css` ; les visuels dans `frontend/public/img/` (`photo-*.jpg`, `promotion/*.jpg`).

---

## 7. Acteurs, rôles et navigation

### Les 12 rôles (`database/seeds/roles.seed.sql`)

| Code | Libellé | Type |
|---|---|---|
| `client` | Client particulier | Externe |
| `client_company` | Client entreprise | Externe |
| `client_tier` | Client tiers (inactif, règles à définir) | Externe |
| `provider` | Prestataire | Externe |
| `vendeur` | Vendeur | Externe |
| `agent_call` | Agent du centre d'appels | Interne |
| `supervisor_call` | Superviseur du centre d'appels | Interne |
| `agent_kyc` | Agent KYC | Interne |
| `agent_finance` | Agent financier / caissier | Interne |
| `ops_manager` | Responsable des opérations | Interne |
| `finance_validator` | Responsable financier / second valideur | Interne |
| `admin` | Administrateur principal | Interne |

Les menus de chaque acteur sont définis dans `frontend/src/app/navigation.ts` et filtrés par les
**69 permissions** de `database/seeds/permissions.seed.sql` (affectations dans
`role-permissions.seed.sql`). Un compte multi-rôles voit l'union de ses menus.

### Comptes de démonstration (`@allbusiness`, mot de passe `allbusiness`)

Créés par `database/seeds/demo-comptes-allbusiness.seed.sql` et
`database/seeds/scenarios.seed.sql`.

| Identifiant | Rôle | Usage |
|---|---|---|
| `client@allbusiness` | client | Demandes, missions, paiements, reçus |
| `client.particulier@allbusiness` | client | Parcours client particulier |
| `client.entreprise@allbusiness` | client_company | KYC entreprise, publicités, demandes |
| `prestataire@allbusiness` | provider | Missions, ordres signés, reversements |
| `vendeur@allbusiness` | vendeur | Produits, ventes, espace promotion |
| `agent@allbusiness` | agent_call | Qualification des demandes, ordres |
| `agent.centre@allbusiness` | agent_call | Second compte centre d'appels |
| `agentkyc@allbusiness` | agent_kyc | File KYC et décisions |
| `resp.operation@allbusiness` | ops_manager | Affectation, suivi, modèle d'ordre |
| `resp.financier@allbusiness` | finance_validator | Seconde validation (R4) |
| `admin@allbusiness` | admin | Supervision, validation publicités/produits |
| `administrateur@allbusiness` | admin | Administrateur principal |

Comptes historiques `@allbusiness.dev` (`admin`, `agent`, `supervisor`, `kyc`, `finance`, `ops`,
`validation`, `client`, `entreprise`, `provider`, `vendeur`) : mêmes rôles, conservés pour les
tests et les démonstrations antérieures. **Tous ces comptes sont interdits en production.**

### Les 5 scénarios de démonstration

`database/seeds/scenarios.seed.sql` prépare des références fixes (`REQ-SIM-…`) couvrant :
1. client particulier — demande, prise en charge, échanges ;
2. client entreprise — dossier entreprise et KYC ;
3. prestataire — mission, ordre et exécution ;
4. chaîne interne — agent, responsable des opérations, finance, second valideur ;
5. vendeur — publication, vente, commission et publicité.

L'écran `/simulations` (administrateur) recalcule l'état de chaque étape depuis les données
réelles : il ne stocke aucun état parallèle.

---

## 8. Base de données

### Migrations (39 fichiers, `database/migrations/`)

| Plage | Contenu |
|---|---|
| 001–004 | Utilisateurs, rôles/permissions, OTP/sessions/tentatives, KYC (dossiers, pièces, décisions) |
| 005 | Catalogue, profils prestataires, spécialités, zones d'intervention |
| 006–008 | Demandes, affectations, missions, ordres, historique, preuves, échéanciers |
| 009–012 | Paiements et événements opérateur, commissions, reversements, finance, reçus |
| 013–014 | Messagerie/support/notifications, paramètres et audit |
| 015–021 | Index, triggers d'immuabilité, références, annulation, transferts, avatar/thème, stockage |
| 022–025 | KYC entreprise (RCCM/NIU), boîte d'envoi, type `vendeur`, localisation à l'inscription |
| 026–032 | Produits, validation, catégories, digitalisation, vitrine, publicités, demandes d'accès |
| 033–038 | Pièces jointes, historique de statut, suivi des scénarios, signatures/ventes, opérations, édition des messages |

`scripts/migrate.ts` applique les fichiers dans l'ordre alphabétique, journalise chaque migration
dans `schema_migrations`, gère les directives `DELIMITER` et ne coupe **jamais** un `;` situé dans
une chaîne ou un JSON (corrigé le 10/11/2026).

### Principales tables (58)

- **Identité & sécurité** : `users`, `roles`, `permissions`, `role_permissions`, `user_roles`,
  `otp_codes`, `sessions`, `login_attempts`, `stored_files`.
- **KYC** : `kyc_cases`, `kyc_documents`, `kyc_decisions`.
- **Catalogue & prestataires** : `service_categories`, `provider_profiles`,
  `provider_specialties`, `provider_service_areas`.
- **Demandes & missions** : `service_requests`, `request_assignments`, `request_attachments`,
  `request_status_history`, `missions`, `mission_orders`, `mission_status_history`,
  `mission_evidences`, `mission_order_templates`.
- **Paiements & finance** : `payment_schedules`, `payments`, `payment_provider_events`,
  `payment_validations`, `commissions`, `payouts`, `refunds`, `financial_accounts`,
  `chart_of_accounts`, `journal_entries`, `journal_lines`, `reconciliations`, `finance_transfers`.
- **Reçus** : `receipt_counters`, `receipts`, `receipt_replacements`.
- **Messagerie & support** : `conversations`, `conversation_participants`, `messages`,
  `support_tickets`, `notifications`, `notification_attempts`, `message_outbox`,
  `message_opt_outs`, `public_contact_messages`.
- **Produits & publicité** : `products`, `product_sales`, `ads`, `ad_access_requests`.
- **Exploitation** : `settings`, `audit_logs`, `sequence_counters`, `user_operations`.

### Seeds (`database/seeds/`, idempotents)

`roles`, `permissions`, `role-permissions`, `catalog` (secteurs/sous-secteurs),
`settings` (société, commission 5 %, seuil 500 000 FCFA, acompte 30 %, clôture 72 h, plan
comptable, comptes CASH/BANK/MTN/AIRTEL), `development-users`, `demo-actors`,
`demo-comptes-allbusiness`, `scenarios`. Détails du schéma : `database/README.md`.

---

## 9. Règles métier et sécurité

### Règles structurantes (R1 → R11)

| Règle | Contenu | Où elle est appliquée |
|---|---|---|
| **R1** | Prestataire sans KYC validé / compte actif : mission refusée | `missions.service.ts`, `providers.service.ts` |
| **R2** | Aucun démarrage sans acompte confirmé | `missions.service.ts` (`startMission`) |
| **R3** | Commission 5 % figée sur la mission, entiers FCFA | `missions.service.ts`, `payments.service.ts` |
| **R4** | Au-delà du seuil : second valideur distinct du créateur | `payments`, `payouts`, `finance.transfers` |
| **R5** | Paiements idempotents (référence externe unique, webhooks rejouables) | `payments.service.ts`, `provider-webhooks` |
| **R6** | Écritures/reçus immuables : annulation tracée, écritures inverses | triggers SQL, `receipts`, `finance` |
| **R7** | Transitions de statut contrôlées ; motif obligatoire pour refus/rejet/annulation | services + `*_status_history` |
| **R8** | Permissions et propriété vérifiées côté backend | `authorize.middleware`, tous les services |
| **R9** | Indicateurs calculés depuis les données sources (jamais saisis) | `dashboard.routes.ts` |
| **R10** | Confirmations atomiques (paiement + écritures + commission + reçu + audit) | transactions SQL |
| **R11** | Configuration centralisée dans `settings`, journalisée | `settings.routes.ts`, `common/utils/settings.ts` |

### Sécurité

- JWT d'accès courte durée + **refresh token en cookie httpOnly**, limitation des tentatives de
  connexion, comptes suspendus refusés.
- **RBAC** : rôles → permissions unitaires (69), contrôle systématique côté API ; les gardes
  frontend ne sont qu'un confort d'affichage.
- Validation d'entrée **Zod** sur les routes sensibles ; rate limiting global configurable.
- **Webhooks signés HMAC** (MTN, Airtel, SentDM) sur corps brut, anti-rejeu, idempotence.
- Documents KYC et avatars servis par des routes authentifiées depuis `storage/` (jamais depuis
  `frontend/public`) ; aucun secret en base ni dans le dépôt.
- Audit immuable des actions sensibles (`audit_logs`), historique de statuts, triggers de
  protection des écritures et des reçus.
- Canaux externes **honnêtes** : sans SMTP/SentDM/clés opérateurs, les messages sont journalisés
  (`log`) et jamais annoncés comme délivrés.

---

## 10. Fonctionnalités par domaine

| Domaine | État | Détail |
|---|---|---|
| Présentation publique | ✅ | Page restaurée (10/11), thème clair/sombre, responsive, 4 profils, vitrine, retour en haut |
| Inscription / connexion | ✅ | 4 profils, consentement légal, OTP e-mail, mot de passe oublié, Google si configuré, 5 pays |
| Profil / paramètres compte | ✅ | Coordonnées, photo privée, mot de passe, changement d'e-mail en 2 étapes, thème persisté |
| KYC | ✅ | Variantes particulier/entreprise (RCCM/NIU), file filtrable, décisions motivées, versions |
| Demandes | ✅ | Création, qualification, affectation, pièces jointes, historique |
| Missions / ordres | ✅ | Ordre versionné, signatures agent/prestataire, acceptation, acompte, preuves, fin, confirmation 72 h |
| Paiements | ✅ | MTN/Airtel/banque/caisse, échéancier, seuil R4, idempotence, reçus |
| Reversements / remboursements | ✅ | Double validation, exécution, écritures inverses |
| Finance / trésorerie | ✅ | 4 comptes, plan comptable, journal équilibré, transferts, rapprochements |
| Reçus | ✅ | 5 types, PDF, vérification publique, annulation tracée |
| Support / messagerie | ✅ | Tickets, conversations liées aux dossiers, notes internes, notifications |
| Produits vendeurs | ✅ | Publication, validation administrative, vitrine, ventes, commission |
| Espace promotion | ✅ | Dépôt, tarifs, paiement **simulé**, validation, publication/expiration, statistiques |
| Exports | ✅ | PDF, XLSX, CSV pour demandes, missions, paiements, journal, audit, ventes |
| Tableaux de bord | ✅ | Indicateurs opérationnels et financiers calculés, séries d'évolution |
| Historique des opérations | ✅ | Journal personnel par jour/mois/tout, export PDF, purge tracée |
| Simulations | ✅ | 5 scénarios recalculés depuis les données réelles |
| Mobile money réel | ⚠️ | Parcours manuel + webhooks signés ; **aucune API opérateur réelle branchée** |
| SMS / WhatsApp / RCS | ⚠️ | Module complet, envoi réel conditionné à `SENT_DM_API_KEY` et à un modèle approuvé |
| E-mails / Google | ⚠️ | Code prêt, actif seulement avec SMTP / `GOOGLE_CLIENT_ID` |
| Écran ventes vendeur | ⚠️ | API et exports opérationnels ; entrée `/ventes` du menu sans route montée (voir §12) |

---

## 11. Vérifications et tests

Vérifications exécutées le **10 novembre 2026** :

| Contrôle | Commande | Résultat |
|---|---|---|
| Types (racine, backend, frontend) | `npm run typecheck` | ✅ 0 erreur |
| Tests d'intégration | `npm test` | ✅ **52/52** (≈ 35 s) |
| Build de production | `npm run build` | ✅ Vite, 2 523 modules |
| Migrations sur base vierge | `npm run migrate -- all_business_test` | ✅ 39 migrations, 58 tables |

La suite `tests/integration.test.ts` tourne contre **MySQL réel** et recrée `all_business_test` à
chaque exécution (migrations + seeds officiels). Blocs couverts :

1. santé, authentification, OTP ; 1bis. pays/téléphone/âge ;
2. permissions et propriété des données (R8) ; 3. KYC et R1 ;
4. mission complète (ordre signé, R2, exécution, confirmation) ;
5. paiements (R4, R5, R10, webhooks) ; 6. reversements, finance, trésorerie ;
7. reçus (PDF, vérification publique, R6) ; 8. paramètres, audit, dashboards, support ;
10. messagerie SentDM ; 16. publications vendeurs ; 17. parcours publicité complet.

Des scripts de contrôle visuel et fonctionnel existent à la racine (`verify-*.tmp.js`,
`tmp/ui-check.mjs`) : ce sont des outils de session, **hors suite automatisée**.

---

## 12. État d'avancement et écarts connus

**Avancement global estimé : ≈ 90 %.** Les parcours métier principaux sont opérationnels et
couverts par les tests ; restent des dépendances externes et quelques finitions d'interface.

### Acquis et vérifiés

- Les 4 profils externes, les 8 profils internes et leurs permissions ; navigation dédiée.
- Cycle complet demande → mission signée → acompte → exécution → confirmation → reçu →
  commission → reversement.
- KYC, finance, support, exports, tableaux de bord, audit, paramètres, historique des opérations.
- Produits vendeurs, publicités et 5 scénarios de démonstration.

### Écarts réels à traiter

| Écart | Détail | Emplacement |
|---|---|---|
| Entrée `/ventes` | Le menu vendeur/admin pointe vers `/ventes`, mais aucune route n'est montée ; `SalesPage.tsx` est un écran vide non importé. L'API `GET /products/sales` et les exports fonctionnent. | `frontend/src/app/navigation.ts`, `features/missions/SalesPage.tsx`, `app/router.tsx` |
| Intégrations externes | MTN/Airtel (API marchande), SMTP, Google et SentDM nécessitent des identifiants réels. Sans eux : mode manuel/journalisé. | `backend/.env`, `backend/src/config/env.ts` |
| Publicité | Paiement **simulé** (`SIMUL-*`), sans transaction opérateur. | `modules/ads/ads.routes.ts` |
| Purge KYC 5 ans | Non automatisée (à valider juridiquement). | — |
| Restauration de sauvegarde | `npm run backup` produit un dump vérifié ; le test de restauration sur base vierge reste à faire. | `scripts/backup.ts` |
| Client tiers | Rôle `client_tier` présent mais inactif, règles métier à définir. | `seeds/roles.seed.sql` |
| Contact public | API `POST /public-contact` conservée ; plus de formulaire sur l'accueil. | `modules/support/public-contact.routes.ts` |
| Code hérité | `client/` (prototype 3 fichiers), `features/validation/PublicationsReviewPage.tsx` (doublon), `tmp/`, `.imgtmp/`, scripts `*.tmp.*` : hors runtime/build. | racine, `client/`, `tmp/` |

### Documentation annexe

- `ALL_BUSINESS_Conception.pdf` — cahier des charges fonctionnel.
- `ALL_BUSINESS_Documentation_Projet.pdf` — **synthèse complète de 5 pages** (architecture,
  modules, interfaces, acteurs, base, état d'avancement).
- `DEPLOIEMENT_ALL_BUSINESS.pdf` — guide de déploiement.
- `docs/analyse.md`, `docs/architecture.md`, `docs/decisions-log.md` — décisions techniques.
- `database/README.md` — schéma et conventions SQL.

---

## 13. Exploitation et dépannage

### Variables d'environnement (`.env.example` → `backend/.env`)

| Groupe | Variables |
|---|---|
| Serveur | `PORT`, `NODE_ENV`, `CORS_ORIGIN` |
| Base | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `TEST_DB_NAME` |
| Sécurité | `JWT_SECRET`, `JWT_EXPIRES_IN`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` |
| Métier | `DEFAULT_COMMISSION_RATE_PCT`, `DEFAULT_DUAL_VALIDATION_THRESHOLD` |
| Notifications | `OTP_CHANNEL`, `MAIL_CHANNEL`, `SMS_CHANNEL`, `SMTP_*`, `SENT_DM_*` |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Stockage | `STORAGE_DIR` |
| Webhooks | secrets MTN / Airtel / SentDM |

### Problèmes fréquents

| Symptôme | Cause | Correction |
|---|---|---|
| `EADDRINUSE :::4000` ou port 5170 occupé | Instance déjà lancée | Fermer l'instance ou `netstat -ano \| grep ":4000" \| grep LISTEN` puis `taskkill //PID <PID> //F` |
| `database: down` / `ER_ACCESS_DENIED` | MySQL arrêté ou mauvais identifiants | Démarrer MySQL 8, vérifier `DB_*` dans `backend/.env` |
| `Table … doesn't exist` | Migrations non appliquées | `npm run migrate && npm run seed` |
| Tests qui ne démarrent pas | MySQL indisponible ou `TEST_DB_NAME` occupé | Vérifier MySQL ; la base de test est supprimée/recréée automatiquement |
| OTP/e-mails non reçus | Canal `log` (aucun SMTP) | Configurer `MAIL_CHANNEL=smtp` + `SMTP_*` |
| Bouton Google absent | `GOOGLE_CLIENT_ID` vide | Renseigner la console Google Cloud |
| SMS non transmis | `SENT_DM_API_KEY` / modèle absents | Renseigner SentDM ; sinon le message reste journalisé |

### Sauvegarde

```bash
npm run backup
# → storage/backups/all_business_AAAAMMJJ-HHMMSS.sql.gz
```

Le script utilise `mysqldump` (transaction unique, triggers, routines), compresse, puis contrôle
la taille et l'en-tête SQL avant d'annoncer le succès.

---

*Documentation mise à jour le 10 novembre 2026 à partir du code réel, des migrations, des seeds et
des tests exécutés. Toute évolution fonctionnelle doit mettre à jour ce README et le PDF de
synthèse.*
