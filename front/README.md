# ALL BUSINESS

**Plateforme de mise en relation économique — Congo-Brazzaville, FCFA.**

ALL BUSINESS met en relation des clients (particuliers, entreprises), des prestataires de services
et des vendeurs de produits. La plateforme encadre chaque dossier de bout en bout : demande,
qualification par un agent, ordre de mission versionné et signé, acompte bloquant, exécution,
preuves, confirmation client, paiements traçés, reçus vérifiables et reversements.

> **Documentation de référence** : `ALL_BUSINESS_Conception.pdf` / `.txt` (cahier des charges) et
> `ALL_BUSINESS_Documentation_Projet.pdf` (synthèse complète de 5 pages, à la racine).
> Audit et vérifications de ce README : **5 décembre 2026**.
> Dernières améliorations de l'espace administrateur : historique/archivage, comptes, publications/publicités, sanctions, paramètres (logo), profil (photo).
> Amélioration de l'espace vendeur (5 déc. 2026) : sidebar en 10 rubriques, tableau de bord avec graphiques produits/ventes, gestion des produits/commandes/ventes/revenus, messagerie, historique et paramètres ; aucune donnée fictive.
> Amélioration complémentaire de l'espace vendeur : tableau de bord à la présentation du responsable des opérations (salutation dynamique, badges numérotés, accès rapides, graphiques avec période sélectionnable, dernières commandes, produits les plus vendus, alertes), correction de la navigation interne par rubrique, regroupement de « Mon profil » et « Paramètres » sous « Mon compte ».
> Améliorations récentes (5 déc. 2026) : titres Historique/Archivage distincts, période par défaut 7 jours sur le tableau de bord, fermeture automatique après suspension/réactivation, optimisation mobile des tableaux, graphiques et secteurs.
> **Corrections du 7 décembre 2026** :
> - **Inscription** : les quatre parcours (client particulier, client entreprise, prestataire, vendeur) créent réellement le compte, attribuent le rôle, ouvrent la session et redirigent vers l’interface du rôle (vendeur → `/vendeur`). Le bouton « Suivant » n’est plus silencieusement désactivé : les champs manquants sont signalés. Le doublon est bloqué côté serveur sur **l’e-mail ET le téléphone**.
> - **Profil prestataire** : informations de paiement MTN Mobile Money / Airtel Money (numéros personnels du prestataire, distincts des numéros officiels), affichées au responsable des opérations ; disponibilité déclarée visible dans l’annuaire des opérations.
> - **KYC** : soumission avec aperçu, agrandissement, remplacement et suppression des justificatifs avant envoi ; confirmation nominative mentionnant l’agent du centre d’appel ; l’agent peut agrandir les pièces dans sa file d’examen ; les compléments demandés sont affichés au prestataire. Limite de deux nouvelles soumissions après rejet contrôlée en base.
> - **Signature financière** : le responsable financier signe réellement (nom + tracé horodaté, enregistrés dans `mission_orders`) ; aucune signature n’est préremplie ni attribuée automatiquement.
> - **Historique administrateur** : colonnes « Source » et « Détail » supprimées ; seules Opération, Date, Statut et Actions restent, l’archivage existant étant conservé.
> - **Messagerie** : pièces jointes (images, PDF, audio), enregistrement et lecture des messages vocaux directement dans la conversation (composant d’aperçu partagé avec la messagerie vendeur), mise en page responsive et sélection d’un interlocuteur interne (agent du centre d’appel, responsable des opérations, responsable financier) pour l’administrateur principal.
> - **Migration 071** : `provider_profiles.payout_mtn_number`, `provider_profiles.payout_airtel_number`, `mission_orders.finance_signature_image`, `mission_orders.finance_signed_at`.
>
> Refonte vendeur (5 déc. 2026) : tableau de bord aligné sur celui des opérations (salutation prénom/nom + date, quatre badges numérotés, anneau des commandes, évolution des ventes 7/15/30 jours avec produits les plus vendus, quatre accès rapides, dernières opérations) et « Mes produits » complet (badges, recherche, filtres catégorie/sous-catégorie/statut/stock, tableau, formulaire par sections avec photos, stock et livraison, brouillon ou soumission, export PDF filtré). La ligne de sélection de la sidebar ne reste plus sur « Tableau de bord » et les coins arrondis restent stables au clic.
> **Corrections et design du 9 décembre 2026 :**
> - **En-tête et pied de page sur mobile** : le logo reste accompagné du texte « ALL BUSINESS » et de son descriptif, en haut comme dans le footer, comme sur ordinateur. L'en-tête mobile passe sur deux lignes (marque, puis menu + actions) pour rester lisible à 390 px.
> - **Annuaire des prestataires** : « Découvrir tous les prestataires » ouvre l'annuaire à son début (`window.scrollTo(0, 0)` au montage) ; le bouton de retour s'appelle désormais « Retour » et ramène à la section précédente — « Découvrir un professionnel » (`#prestataires`) ou, après le choix d'un secteur, « Nos domaines d'activité » (`#secteurs`). Les profils, « Retour à l'annuaire » et « Voir d'autres profils » sont inchangés ; l'annuaire n'affiche que les dossiers KYC validés et le compteur affiche « 0 prestataire trouvé » quand aucun profil ne correspond.
> - **Avis clients** : recliquer sur l'étoile déjà sélectionnée annule la note (retour à 0).
> - **Retour depuis le choix du type de client** : l'écran « Souhaitez-vous contacter ce prestataire ? » et sa mention « Revenir au profil » ramènent au début du profil du prestataire sélectionné (remontée en haut de page à l'ouverture du profil).
> - **Formulaire d'inscription** : « Annuler » revient exactement à la section « Rejoignez-nous » (`#rejoindre`) de l'accueil, identifiant corrigé après la refonte de la vitrine.
> - **Écritures des quatre formulaires** (client particulier, prestataire, client entreprise, vendeur) : titre d'étape souligné d'un filet dégradé, libellés et légendes homogènes (12 px, graisse 700, interlettrage léger), aides et messages d'erreur recomposés, barre d'étapes en pastilles rondes et bordures alignées sur l'identité rouge de l'enveloppe publique.
> - **Champs de saisie** : hauteur uniforme (48 px), coins arrondis à 10 px, contour fin et ombre discrète, chevron dessiné sur les listes déroulantes, zones de texte plus hautes et redimensionnables, états survol / focus / lecture seule (nationalité) / désactivé, champ en erreur signalé par `aria-invalid` (bordure et fond rouges), police à 16 px sur mobile pour éviter le zoom iOS.
> - **Boutons « Précédent », « Suivant » et « Annuler »** en rouge professionnel : actions principales pleines (`#b91c1c`, texte blanc), actions secondaires contourées de rouge ; lisibilité contrôlée en modes clair et sombre.
> - **Périmètre** : aucun libellé, aucune étape et aucun texte des formulaires modifiés ; connexion et mot de passe oublié inchangés. Styles dans `frontend/src/features/public/presentation.css` (enveloppe `.ab-auth-public`), plus les attributs `aria-invalid` dans `RegisterPage.tsx`.
> - **Vérifications** : `tsc --noEmit` et `vite build` passent ; navigation testée au navigateur (annuaire ouvert en haut, « Retour » vers `#prestataires`, « Annuler » vers `#rejoindre` à 0 px) et rendu contrôlé en clair et sombre, sur ordinateur (1280 px) et mobile (390 px).
> - **Espace Promotion** : la section de l'accueil présente exactement **quatre affiches de démonstration** — images **1, 2, 4 et 5** du dossier `images_projet` (l'image 3 n'est pas utilisée), copiées dans `frontend/public/img/promotion/annonce-*.jpg`. Elles reprennent la disposition des quatre cartes « Découvrir nos secteurs d'activité » (quatre colonnes, deux sur mobile) ; la barre de recherche, « Réinitialiser » puis les filtres **Électronique / Maison / Équipement** (sans « Tous ») restent sur une même ligne. Un clic sur une affiche ouvre deux actions : « Se connecter », puis « Créer un compte » à sa droite. Le bouton « Voir toutes les annonces » ouvre la page dédiée **`/annonces`** — seule interface listant l'intégralité des annonces publiées (`products/public`, filtres et recherche complets) — et son bouton « Retour à l'accueil » ramène à l'espace Promotion (`/#promotions`). Les anciennes affiches de démonstration (`img/promos`) sont supprimées. Fichiers : `features/public/promotions.tsx` (partagé), `PromotionsPublicPage.tsx`, `HomePage.tsx`, `presentation.css`, route dans `app/router.tsx`.
> - **Trouver un prestataire (espace client et entreprise)** : l'annuaire n'affiche provisoirement aucun profil ni photo ; un message invite à revenir prochainement, en attendant que seuls les dossiers KYC validés y soient publiés.
> - **Vérifications** : recherche, réinitialisation, filtres, état vide, ouverture d'une affiche et de ses deux actions, passage à `/annonces` puis retour à `#promotions`, état vide de « Trouver un prestataire » testés au navigateur (aucune erreur console) ; `tsc --noEmit` et `vite build` passent ; rendu contrôlé en modes **clair et sombre**, à 1440 et 430 px.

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
| Nature | Monorepo npm (workspaces `frontend`, `shared`) + backend autonome à `../backend` |
| API | Express + TypeScript, préfixe `/api/v1`, 20 modules métier |
| Interface | React 18 + TypeScript + Vite, 43 routes (9 publiques, 34 privées) |
| Base | MySQL 8 — 70 migrations, **62 tables** |
| Habilitations | **12 rôles**, **69 permissions** unitaires |
| Tests | **53 tests d'intégration** (MySQL réel + Supertest), 12 blocs |
| Comptes de démo | 12 comptes `@allbusiness`, mot de passe commun `allbusiness` |
| Langue / devise | Français, FCFA (BIGINT, calculs entiers côté serveur) |

### Ce que fait la plateforme

- **Visiteur** : page de présentation au design du prototype (hero, prestataires réels, 4 étapes,
  secteurs, promotions filtrables, section « Rejoignez-nous »), annuaire public et fiches des
  prestataires validés (`/professionnels`, données synchronisées avec « Mon profil public »,
  aucune coordonnée personnelle exposée), parcours de contact (`/contacter/:publicId` : type de
  client → compte → demande, prestataire conservé), inscription par profil et connexion dans la
  carte scindée du prototype, pages légales, support public, vérification d'un reçu.
  Le type de client et l'étape du parcours contact sont portés par l'URL (`type`/`step`) et le
  paramètre `redirect` (chemin local uniquement) ramène, après inscription ou connexion réussie,
  à la demande avec le prestataire sélectionné. Les fiches affichent les avis clients vérifiés
  (un avis par mission terminée, migration 075) avec note moyenne ; la vitrine utilise Manrope
  et DM Sans auto-hébergées (`/fonts/*.woff2`, zéro dépendance réseau au premier rendu).
- **Client** : création et suivi de demandes, missions, ordres de mission, KYC, paiements, reçus,
  annuaire des prestataires, marché des produits, messagerie et réclamations.
- **Prestataire** : profil professionnel et spécialités, tableau de bord dédié, missions reçues /
  acceptées / rejetées avec signature électronique, exécution et preuves, incidents et assistance,
  rémunérations et reversements, messagerie, historique complet (filtres jour/mois, export PDF),
  profil et KYC (jamais auto-validé).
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
│   ├── migrations/              001 → 055 (56 fichiers)
│   ├── seeds/                   rôles, permissions, catalogue, paramètres, comptes, scénarios
│   └── README.md                description du schéma
├── shared/src/                  enums, types, géo/référentiels partagés
├── scripts/                     migrate.ts, seed.ts, dev.mjs, backup.ts
├── tests/                       integration.test.ts (53 tests) + setup MySQL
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
| Utilisateurs | `modules/users/users.routes.ts` | `/users`, `/users/call-center/clients`, `/users/me`, avatar, e-mail, `/:publicId/roles`, `/:publicId/status`, `/:publicId/nominate-admin`, `/roles`, `/roles/permissions` | Comptes internes, annuaire clients du centre d'appels, rôles, profil, photo, statut |
| Catalogue | `modules/catalog/catalog.routes.ts` | `/categories` (GET, POST, PATCH) | Secteurs et sous-secteurs |
| Prestataires | `modules/providers/providers.routes.ts` | `/providers`, `/providers/me`, `/:publicId`, `/:publicId/eligibility` | Annuaire, profil pro, éligibilité (R1) |
| Produits | `modules/products/products.routes.ts` | `/products`, `/products/public`, `/products/image`, `/products/images/:id`, `/products/mine.pdf`, `/:publicId/review`, `/:publicId/contact`, `/products/sales`, `/:publicId/sales` | Publications vendeurs, vitrine, ventes, commissions, export PDF filtré |
| Publicité | `modules/ads/ads.routes.ts` | `/ads`, `/ads/published`, `/ads/access`, `access-request(s)`, `/:publicId/pay`, `/:publicId/review`, `/ads/stats` | Espace promotion, paiement simulé, validation, publication |
| KYC | `modules/kyc/kyc.routes.ts` | `/kyc/submit`, `/me`, `/queue`, `/cases/:id`, `/cases/:id/decision`, `/cases/:id/observations`, `/documents`, `/files/:id` | Dossiers, pièces privées, décisions motivées, observations internes |
| Demandes | `modules/requests/requests.routes.ts` | `/requests`, `/:id`, `/:id/assign`, `/:id/status`, `/:id/attachments`, `/:id/history` | Demande, affectation, pièces jointes, historique |
| Missions | `modules/missions/missions.routes.ts` | `/missions`, `/orders`, `/order-template` (+ Word), `/:id/order.pdf`, `send-order`, `respond`, `start`, `evidences`, `end`, `confirm`, `status` | Ordre versionné/signé, exécution, preuves, clôture |
| Paiements | `modules/payments/payments.routes.ts` | `/payments`, `/:id`, `/:id/validate`, `/:id/confirm`, `/:id/fail`, `/provider-events`, webhooks signés | Encaissements, seuil R4, idempotence R5 |
| Reversements | `modules/payments/payouts.routes.ts` | `/payouts`, `/:id/examine`, `/:id/validate`, `/:id/pay` (référence de transaction), `/:id/fail` | Reversements, examen, validation, paiement avec référence |
| Finance | `modules/finance/finance.routes.ts` | `/finance/treasury`, `/journal`, `/transfers`, `/transfers/:id/validate`, `/execute`, `/reconciliations`, `/indicators`, `/commission-rates` (GET/POST/PATCH/DELETE) | Trésorerie, journal, transferts, rapprochements, barèmes de commissions |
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
| `/vendeur`, `/vendeur/products`, `/vendeur/products/nouveau`, `/vendeur/products/:publicId`, `/vendeur/products/:publicId/modifier`, `/vendeur/orders`, `/vendeur/sales`, `/vendeur/commissions`, `/vendeur/revenue`, `/vendeur/messages`, `/vendeur/reviews`, `/vendeur/history`, `/vendeur/profile`, `/vendeur/settings` | `features/vendeur/VendeurRoutes` | product.manage_own (portée serveur) |

> Les permissions affichées sont celles des gardes d'interface. **Le backend reste la référence**
> (R8) : chaque route API revérifie permission, propriété de la ressource et règles métier.

### Espaces dédiés (`/espace-client/*`, `/espace-agent/*`, `/espace-operations/*`, `/espace-finance/*`)

Quatre interfaces remplacent le layout commun pour des acteurs précis :

| Préfixe | Acteurs | Layout | Contenu |
|---|---|---|---|
| `/espace-client/*` | `client` | `features/client-particulier/ClientParticulierLayout.tsx` | tableau de bord, prestataires, produits, demandes, missions, paiements, messagerie, réclamations, historique, KYC, profil, paramètres |
| `/espace-entreprise/*` | `client_company` | `features/client-entreprise/ClientEntrepriseLayout.tsx` | tableau de bord, prestataires, demandes, missions, paiements et conditions, mes reçus, messagerie, réclamations, historique, profil de l'entreprise, KYC, paramètres |
| `/espace-agent/*` | `agent_call`, `supervisor_call` | `features/agent-centre-appel/AgentCentreAppelLayout.tsx` | tableau de bord, demandes reçues, clients, messagerie, vérification KYC, suivi des dossiers, profil, paramètres |
| `/espace-operations/*` | `ops_manager` | `features/operations-manager/OperationsLayout.tsx` | tableau de bord (six indicateurs exacts), dossiers à valider, vérification KYC, gestion et attribution des prestataires, assistant intelligent, validation des ordres de mission, suivi des missions, incidents et assistance, gestion des réclamations, messagerie, notifications, historique, profil, paramètres |
| `/espace-finance/*` | `finance_validator`, `agent_finance` | `features/finance/FinanceLayout.tsx` | tableau de bord nominatif, opérations à valider (dossiers transmis par les opérations), reversements à valider, trésorerie globale, soldes et rapprochement, ventes et commissions vendeurs, messagerie, historique, profil, paramètres |

L'espace agent reprend à l'identique la coque du client particulier (sidebar repliable, topbar,
notifications, bascule clair/sombre, responsive mobile). Les accès sont filtrés par le guard
`RequireAgentCallCenter` dans `app/guards.tsx` ; depuis `/dashboard`, un `agent_call` est redirigé
vers `/espace-agent/tableau-de-bord`. De même, un `ops_manager` est redirigé de `/dashboard`
vers `/espace-operations/tableau-de-bord` et protégé par `RequireOpsManager`. Un `finance_validator`
est redirigé de `/dashboard` vers `/espace-finance/tableau-de-bord`, et l'ancienne page `/finance`
le renvoie vers `/espace-finance/tresorerie` : le tableau de bord générique et l'ancienne interface
finance ne lui sont plus jamais présentés. L'espace est protégé par `RequireFinance`.

Un `client_company` est redirigé de `/dashboard` vers `/espace-entreprise/tableau-de-bord`,
protégé par `RequireClientEntreprise`. Les notifications in-app pointent vers l'espace entreprise
(`/espace-entreprise/*`) pour les comptes entreprise.

Les pages métier du centre d'appels sont dédiées :

| Page | Fichier | Contenu |
|---|---|---|
| Demandes reçues | `agent-centre-appel/DemandesRecuesPage.tsx` | statistiques, recherche, filtres type de client / secteur / statut / période, tableau (référence, client, type, secteur, objet, date, agent, statut) et accès au détail |
| Clients | `agent-centre-appel/ClientsPage.tsx` | annuaire des clients actifs, filtres type / statut / inscription, nombre de demandes, fiche client avec coordonnées et historique des demandes |
| Vérification KYC | `agent-centre-appel/KycAgentPage.tsx` | file d'examen, filtres statut / type, détail des pièces, téléchargement contrôlé, décisions (valider, rejeter, demander des pièces) avec confirmation, observations internes |
| Suivi des dossiers | `agent-centre-appel/SuiviDossiersPage.tsx` | avancement, dernière activité, filtres recherche / statut / type de client, accès au dossier |
| Messagerie | `features/messages/MessagesPage.tsx` | conversations liées aux demandes |

L'espace responsable des opérations — refonte des interfaces internes (2026-11) :

Le menu latéral suit l'ordre imposé par le cahier des charges : Tableau de bord, Demandes et
dossiers à valider, Vérification KYC, Gestion Attribution des prestataires, Assistant
intelligent, Validation des ordres de mission, Suivi des missions, Incidents et assistance,
Gestion des réclamations, Messagerie, Notifications, Historique, Mon profil, Paramètres.

| Rubrique | Fichier | Contenu |
|---|---|---|
| Tableau de bord | `operations-manager/OpsDashboardPage.tsx` | six indicateurs exacts (demandes reçues, dossiers en attente, prestataires affectés, missions démarrées, missions terminées, réclamations en attente), sans badge « Missions en cours » ni accès rapides |
| Demandes et dossiers à valider | `operations-manager/OpsDossiersPage.tsx` | tableau des dossiers transmis par l'agent (référence, client, type de profil, secteur, sous-secteur, date, agent, statut, actions), recherche et filtres statut/secteur/période, consultation dossier complet (client, besoins, documents, vérification KYC, observations, signature de l'agent, historique), décisions selon statut (consulter, valider, rejeter, demander correction, demander complément, retourner à l'agent) |
| Vérification KYC | `agent-centre-appel/KycAgentPage.tsx` | utilisée via `/verification-kyc`, renommée « Vérification KYC » ; contrôle des mismatchs KYC réalisés par l'agent (particuliers, entreprises, prestataires), documents, résultats, motifs, décisions (accepter, rejeter, demander documents complémentaires, consulter l'historique) |
| Gestion Attribution des prestataires | `operations-manager/OpsProvidersPage.tsx` | annuaire avec recherche et filtres sector/sous-secteur/localisation/disponibilité, identité, compétences, expérience, localisation, disponibilité, évaluations, missions antérieures, comparaison, affectation |
| Assistant intelligent | `operations-manager/OpsAssistantPage.tsx` | analyse des demandes validées, trois propositions classées par compatibilité (%, compétences, expérience, localisation, disponibilité, évaluations, missions antérieures, explication synthétique), actions consulter le profil, comparer, retenir un prestataire (IA recommande, n'valide jamais seule) |
| Validation des ordres de mission | `operations-manager/OpsOrdersPage.tsx` | registre des ordres, signature, envoi, réponse du prestataire, suivi des signatures, signature finale, transmission au financier |
| Suivi des missions | `operations-manager/OpsSupervisionPage.tsx` | missions par statut (autorisées, démarrées, terminées, en retard, suspendues), filtres statut/prestataire/période, détails, progression, rapports, incidents associés |
| Incidents et assistance | `operations-manager/OpsIncidentsPage.tsx` | tickets liés à une mission (signalé, en cours de traitement, résolu, clôturé), consultation, réponse, note interne, demander précisions, suspendre la mission, réaffecter un prestataire, marquer résolu, clôturer, historique des échanges, décisions, suspensions et réaffectations |
| Gestion des réclamations | `operations-manager/OpsClaimsPage.tsx` | tickets sans mission (référence, client, mission, motif, date, statut, actions), filtres statut/période/type, décisions historisées |
| Messagerie | `agent-centre-appel/AgentMessageriePage.tsx` | messagerie partagée, propre à l'espace courant (opérations, client, agent) |
| Notifications | `operations-manager/OpsNotificationsPage.tsx` | page pleine, contenu intégral, actions alignées (marquer lu, ouvrir + répondre, corbeille), réponse vers la messagerie, icône messagerie |
| Historique | `agent-centre-appel/HistoriqueAgentPage.tsx` | journal personnelles de mes opérations, suppression immédiate, description affichée, export PDF identifiant l'utilisateur |
| Profil / Paramètres | `agent-centre-appel/AgentProfilePage.tsx`, `AgentSettingsPage.tsx` | profil, paramètres utilisateur |

Les notifications sont mises à jour en temps réel : le tiroir de la sidebar et la page
pleine écoutent `ab-notifications-changed` et réappliquent leurs actions optimistes.
Les actions du panneau et de la page sont optimistes (état local lu/supprimé) pour ne pas
dépendre du seul rechargement du parent. Cliquer sur une notification la marque comme lue ;
le bouton « Marquer comme lu » fonctionne de lui-même. La question vers un agent
transmise à un client est communiquée au responsable des opérations avec l'essentiel
(document demandé, complément attendu, anomalie signalée, rejets).

L'espace responsable financier — interface unique (2026-12) :

Une seule coque (`FinanceLayout.tsx`) et une page dédiée par entrée du sidebar, sans seconde
disposition. Le menu suit l'ordre imposé : Tableau de bord, Opérations à valider, Reversements à
valider, Trésorerie globale, Soldes et rapprochement, Ventes et commissions vendeurs, Messagerie,
Historique, Mon profil, Paramètres. Toutes les pages partagent le même en-tête (sans surtitre),
les mêmes badges statistiques (sans numérotation décorative), la même barre recherche/filtres compacte (recherche,
filtres et boutons sur une seule ligne) et les mêmes tableaux. Les actions utiles (préparer un
transfert, enregistrer un rapprochement, ajouter un taux, actualiser, exporter) sont placées dans
l'en-tête de la rubrique concernée, et non plus dans un bloc d'accès rapides sur le tableau de bord.

| Rubrique | Fichier | Contenu |
|---|---|---|
| Tableau de bord | `finance/FinanceDashboardPage.tsx` | salutation dynamique avec prénom et nom, six badges agrandis sans numérotation (dossiers transmis, reversements, volume, commissions nettes, dû aux prestataires, trésorerie), répartition des opérations (anneau avec total au centre), activité financière entrées/sorties, dernières demandes et dernières opérations |
| Opérations à valider | `finance/FinanceOperationsPage.tsx` | uniquement les dossiers **transmis par le responsable des opérations** : consultation, montants et missions rattachées, pièces jointes, circuit de validation, décision sur le dossier (valider, rejeter avec motif, retourner aux opérations) et validation distincte des paiements liés |
| Reversements à valider | `finance/FinancePayoutsPage.tsx` | bénéficiaire, mission, montant et commission, approbation, rejet motivé, puis exécution effective du reversement |
| Trésorerie globale | `finance/FinanceTreasuryPage.tsx` | soldes réels par compte (banque, MTN Mobile Money, Airtel Money, caisse), mouvements et transferts internes, préparation, validation et exécution |
| Soldes et rapprochement | `finance/FinanceReconciliationPage.tsx` | solde théorique / constaté, écart conservé et justifié, enregistrement du rapprochement, journal des écritures |
| Ventes et commissions vendeurs | `finance/FinanceSalesPage.tsx` | ventes, montants bruts, commissions et net dû aux vendeurs ; barème officiel par secteur et sous-catégorie (aucun taux inventé) ; import d'un barème depuis une image avec vérification et correction avant enregistrement (vendeurs, prestataires et autres bénéficiaires) |
| Messagerie | `agent-centre-appel/AgentMessageriePage.tsx` | échanges rattachés aux dossiers, liens internes adaptés à l'espace finance |
| Historique | `finance/FinanceHistoryPage.tsx` | traçabilité : action, date, heure, référence et détails, suppression d'une entrée via icône de corbeille, export PDF |
| Profil / Paramètres | `agent-centre-appel/AgentProfilePage.tsx`, `AgentSettingsPage.tsx` | profil et confort d'affichage, inchangés |

Le retour d'un dossier par le responsable financier renvoie celui-ci aux opérations pour
régularisation (étape `finance_review`, action `return`) : l'étape agent reste acquise, l'étape
opérations et l'étape financière doivent être rejouées. La validation d'un dossier, la validation
d'un paiement et l'exécution d'un reversement restent trois décisions distinctes.

Composants partagés visuels : `agent-centre-appel/agent-ui.tsx`.

La vérification KYC des prestataires doit obligatoirement être validée (règle R1) : un
attribution échoue si le prestataire n'a pas de KYC approuvé.

### Gestion des publications (`/publications`)

`PublicationsReviewPage.tsx` affiche un tableau unique (vendeur, produit, visuel, date, statut,
actions alignées à droite) avec filtres ordonnés **Approuvées / En attente / Rejetées**,
« Approuvées » sélectionné par défaut, recherche et pagination. Les visuels utilisent
`publicationImage()` (`resolveApiUrl` + `isPhotograph` + `realPhotoForProduct`) : les vraies photos
de la vitrine sont affichées à la place des icônes. L'endpoint public `/products/public` applique le
même tri (`created_at DESC, id DESC`) et la même limite (200) que l'onglet Approuvées, ce qui
garantit la synchronisation entre l'admin, la page de présentation, le client particulier et le
client entreprise. Styles dans `products.css` (thèmes clair/sombre et mobile).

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

### Réorganisation de l'espace administrateur (nov. 2026)

Le sidebar de l'administrateur principal suit désormais l'ordre imposé par le cahier des charges :
Tableau de bord, Gestion des comptes, Secteurs et sous-secteurs, Gestion des paramètres métier,
Gestion des publications, Historique et journaux d'activité, Messagerie interne, Modèle d'ordre de
mission, Mon profil, Paramètres, Déconnexion. Les entrées hors périmètre (scénarios de simulation,
annuaire des prestataires, supervision des missions, gestion financière, consoles SMS/WhatsApp,
KYC) ont été retirées du menu administrateur ; leurs routes restent disponibles pour les acteurs
compétents. La déconnexion est présentée en rouge en bas du sidebar, déroulant indépendamment du
contenu principal. La connexion Google est câblée côté interface (Google Identity Services) et
activée automatiquement lorsque `GOOGLE_CLIENT_ID` est renseigné.

### Refonte de l'espace administrateur principal (décembre 2026)

Le menu latéral comporte dix rubriques, dans l'ordre demandé : Tableau de bord, Gestion des
comptes, Secteurs et sous-secteurs, Vérification KYC, Publications et publicités, Gestion des
sanctions, Messagerie, Historique, Mon profil, Paramètres. Un espacement dédié (`.client-app.is-admin`)
aère la navigation sans toucher aux autres acteurs.

| Module | Route | Fichiers | Contenu |
|---|---|---|---|
| Tableau de bord | `/dashboard` | `features/dashboard/AdminDashboard.tsx` + `dashboard.css` | six badges numérotés calculés depuis les données réelles (utilisateurs inscrits, actifs, internes, KYC en attente, publications en attente, comptes suspendus), anneau de répartition des comptes à gauche avec total au centre et pourcentages, évolution des demandes et missions |
| Vérification KYC interne | `/kyc-administrateur` | `features/admin/AdminKycPage.tsx` | dossiers des responsables des opérations, agents du centre d'appel et responsables financiers, badges numérotés, consultation des pièces (stockage privé), décisions motivées et historique conservé |
| Gestion des sanctions | `/sanctions` | `features/admin/SanctionsPage.tsx` | badges En attente / Actives / Définitives / Levées, ouverture d'un dossier, prononcé, exclusion définitive, levée motivée, suspension et révocation de session du compte visé |
| Archivage | `/historique-administrateur` | `features/admin/AdminHistoryPage.tsx` | opérations, source, détail, date, statut, actions ; suppression archivée 30 jours, restauration ; export PDF ; bouton retour blanc/noir |

Backend ajouté : `modules/admin/admin.routes.ts` (monté sous `/api/v1/admin`), migration
`058_admin_space.sql` (tables `sanctions`, `internal_kyc_reviews`, `trash_items`, colonne
`users.must_change_password`) et utilitaire `common/utils/trash.ts`. Le tableau de bord admin
expose désormais `activeUsers`, `internalUsers`, `suspendedAccounts`, `kycPending` et
`publicationsPending` dans `GET /api/v1/dashboard/admin`. Dernières corrections : sanctions avec
catégorie de compte et recherche, renommage « Publicité et publication », KYC avec notification de
rejet et demande de pièces, suppression définitive des comptes avec révocation des sessions,
archivage avec colonnes Opérations/Source/Détail/Date/Statut/Actions et export PDF.

**Gestion des comptes.** La barre de recherche, le bouton bleu « Rechercher » et le bouton
« Réinitialiser » tiennent sur une seule ligne. Les rôles proposés à la création sont limités à
Agent du centre d'appel, Responsable des opérations et Responsable financier. La création génère
un **mot de passe provisoire** (ou accepte un mot de passe fourni, également provisoire) et envoie
un e-mail professionnel avec le nom, le rôle, le lien de connexion et les informations
d'activation. `must_change_password` impose son remplacement à la première connexion (redirection
vers `/parametres-compte`). Aucun mot de passe permanent n'est envoyé en clair.

**Transfert du rôle administrateur.** `POST /api/v1/users/:publicId/transfer-admin` exige le mot
de passe de l'administrateur en exercice, attribue le rôle au compte interne actif choisi, retire
immédiatement le rôle et toutes les sessions de l'ancien titulaire, refuse tout transfert qui
laisserait la plateforme sans administrateur actif et journalise l'opération (`users.admin_transferred`).

**Publicités.** La grille par défaut propose 1 jour, 1 semaine, 2 semaines et 1 mois (2 000 /
10 000 / 18 000 / 30 000 FCFA) ; l'administrateur peut ajouter ou modifier une durée depuis
« Tarifs & durées ». La migration 058 ne remplace que la grille d'origine, jamais une grille
personnalisée. La responsabilité des commissions reste celle du responsable financier : aucune
configuration de barème n'a été ajoutée à l'espace administrateur.

**Vérifications effectuées.** `npm run migrate` (058 appliquée), `npm run typecheck`, `npm run build`,
et appels réels sur les endpoints `dashboard/admin`, `admin/history`, `admin/kyc-internal`,
`admin/sanctions` (création → prononcé → levée), `admin/trash` (suppression → restauration) et
création de compte interne (e-mail journalisé faute de SMTP, mot de passe provisoire renvoyé).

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

### Migrations (70 fichiers, `database/migrations/`)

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
| 039–042 | Suppression d'une entrée d'audit, fonction de l'acteur interne, accès KYC du centre d'appels, observations KYC |
| 043–045 | Circuit de validation des demandes (étapes agent → opérations → finance), barèmes de commissions, accès KYC |
| 046–049 | Interface responsable des opérations, notifications assistant, signature des messages, circuit de signature des ordres |
| 050–052 | Accès KYC opérations, purge des opérations refusées, modération des messages |
| 053–055 | Barèmes de commissions (secteur/catégorie/sous-catégorie), permission `commission.manage`, interface responsable financier (`examine`, `examined_at`) |
| 056–057 | Signatures manuscrites prestataire/opérations, données professionnelles complémentaires, justificatif sur ticket support |
| 058–062 | Espace administrateur, affinages, comptes supprimés, logo d'entreprise, fichiers du logo |
| 063 | Gestion vendeur des produits : marque, stock et seuil d'alerte, disponibilité, livraison, galerie photos |
| 064–068 | Messagerie vendeur, demandes de paiement client, numéro MTN Money, commandes produits, avis produits |
| 069 | `provider_profiles.legal_name` nullable — correction de la création de compte prestataire |
| 070 | Limite stricte de 2 nouvelles soumissions KYC après rejet (contrôle en base) |
| 071 | Numéros Mobile Money du prestataire, signature financière du responsable financier |
| 072 | `provider_profiles.id` en clé primaire |
| 073 | Suppression des catégories de produits de la messagerie |
| 074 | Colonne `users.last_login` (dernière connexion) |
| 075 | Avis clients prestataires vérifiés par mission terminée (`provider_reviews`) |

`scripts/migrate.ts` applique les fichiers dans l'ordre alphabétique, journalise chaque migration
dans `schema_migrations`, gère les directives `DELIMITER` et ne coupe **jamais** un `;` situé dans
une chaîne ou un JSON (corrigé le 10/11/2026).

### Principales tables (58)

- **Identité & sécurité** : `users`, `roles`, `permissions`, `role_permissions`, `user_roles`,
  `otp_codes`, `sessions`, `login_attempts`, `stored_files`.
- **KYC** : `kyc_cases`, `kyc_documents`, `kyc_decisions`, `kyc_observations`.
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
| Tests d'intégration | `npm test` | ✅ **53/53** (≈ 37 s) |
| Build de production | `npm run build` | ✅ Vite, 2 523 modules |
| Migrations sur base vierge | `npm run migrate -- all_business_test` | ✅ 56 migrations, 59 tables |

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

- Création de compte pour les trois profils externes (particulier, prestataire, entreprise) :
  compte réellement créé en base, rôle/permissions attribués, session ouverte et redirection
  vers l'interface personnelle correspondante (`/espace-client`, `/dashboard`, `/espace-entreprise`).
- Re-soumission KYC prestataire : bouton « Soumettre une nouvelle demande » disponible
  uniquement après rejet, réinitialisation du formulaire, limite stricte de 2 nouvelles
  soumissions contrôlée en base (`kyc_cases.resubmission_count`).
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

### Interfaces prestataire et responsable des opérations (décembre 2026)

- **Paramètres** : le prestataire utilise la même page et les mêmes blocs visuels que le responsable
  des opérations (`cp-app` / `cp-card`). La cause de l'écart précédent était l'absence des variables
  CSS `--cp-*` hors de `.cp-app` ; le conteneur est désormais appliqué à la page du prestataire.
- **Menu de l'avatar** : les deux interfaces proposent Profil, Paramètres et Déconnexion.
- **Photos** : la photo fournie à l'inscription sert d'avatar initial ; import, remplacement et
  suppression restent disponibles. La géolocalisation de l'adresse est conservée dans
  `users.profile_details.geolocation` et renvoyée par `GET /auth/me`.
- **Mode sombre** : les paramètres et l'historique du prestataire utilisent le contexte `cp-app`,
  donc les variables sombres s'appliquent comme chez le responsable des opérations.
- **Historique** : colonne « Opérations » en français, colonne Description limitée, corbeille
  indépendante en dernière position (rouge en mode clair et sombre). Les filtres jour, mois et type
  sont conservés ; les filtres Du/Au ont été retirés de « Mes missions ».
- **Connexion et présentation** : champs e-mail avec fond/texte sombres (y compris autofill) et
  boutons thème / Se connecter avec un style sombre explicite, sans transparence.
- **Adresses** : l'adresse physique est modifiable dans tous les profils. Dans le profil des
  opérations, le bouton « Changer le mot de passe » est aligné avec le champ Adresse, sous l'e-mail.
- **Reçus** : filtres Type (Récent/Ancien) et Statut (En attente/Payé/Échoué) sur une ligne ;
  consultation PDF intégrée et téléchargement séparé. Le PDF reprend la référence de mission, les
  parties, le montant, le statut du paiement et le QR code de vérification.
- **Ordre de mission** : page 2 réservée aux signatures (nom, prénom, fonction, date, emplacement)
  dans l'ordre agent → prestataire → opérations → finance.

### Évolutions du 6 décembre 2026 — suivi, paiements clients et reçus

- **Assistance IA (agent)** : l'acceptation d'une proposition redirige l'agent vers « Dossier client », sur l'action « Ouvrir », pour vérifier, signer et transmettre le dossier.
- **Opérations** : le bouton final de demande de complément est renommé « Envoyer le complément » ; après validation d'un dossier, l'interface ouvre « Gestion des prestataires » sur « Demandes à attribuer ».
- **Suivi client** : `GET /requests/:publicId` renvoie désormais le circuit réel (`workflow`) ; la page « Évolution du dossier » affiche les étapes existantes et les étapes complémentaires (analyse, complément, retour, signatures, attribution, validation financière, choix et confirmation du paiement, mission en cours, prestation terminée, clôture) avec leur état réel. Le suivi se rafraîchit automatiquement toutes les 20 secondes, sans actualisation manuelle.
- **Notifications** : un retour de dossier (opérations ou finance) notifie aussi le client ; la validation financière de l'ordre de mission notifie le client et lui transmet le document.
- **Salutations** : le tableau de bord client affiche « Bonjour/Bonsoir, Prénom Nom » à partir du profil connecté ; l'espace financier affiche exactement « Espace responsable des finances » juste au-dessus de la salutation, comme l'espace des opérations.
- **Paiements clients et reçus** : nouvelle rubrique « Paiements et reçus » dans l'espace responsable financier. Le client choisit 50 %, 100 % ou le solde restant depuis l'ordre de mission, consulte les numéros officiels MTN Money / Airtel Money et les instructions, puis transmet sa preuve (capture et/ou référence de transaction). Le responsable financier vérifie manuellement la transaction, confirme le montant réellement constaté et génère le reçu correspondant (PDF consultable et téléchargeable côté client).
- **Numéros officiels** : MTN Money et Airtel Money sont deux champs distincts gérés par le responsable financier depuis « Paiements et reçus » (paramètres `mtn_money_number`, `airtel_money_number` et `payment_instructions`), repris dans le PDF de l'ordre de mission et dans l'espace client.
- **Blocage du démarrage** : le choix du paiement n'est possible qu'après validation financière de l'ordre de mission ; le démarrage reste bloqué sans acompte confirmé et validation financière (R2).
- **Reçus** : le filtre `status=issued` est accepté par l'API, en plus de `paye` / `attente` / `echec`.
- **Backend** : migration `065_client_payment_requests.sql` (table `client_payment_requests`, paramètres de paiement, permission `payment.confirm` du responsable financier), complétée par `066_mtn_money_number.sql` (deuxième numéro officiel) ; endpoints `GET/PUT /payments/instructions`, `GET/POST /payments/requests`, `POST /payments/requests/:publicId/proof`, `GET /payments/requests/:publicId/proof`, `POST /payments/requests/:publicId/review`.

### Retouches ciblées du 6 décembre 2026 — KYC, finance, historique et signatures

- **KYC client** : bouton blanc « Reprendre la demande » en haut de la page, avec flèche, pour reprendre, corriger ou compléter le dossier et le soumettre à nouveau. Le bouton « Réinitialiser le formulaire » est supprimé, ainsi que les libellés bleus d'en-tête (les titres des rubriques restent inchangés).
- **Espace finance** : en-tête exact « Espace responsable des finances » au-dessus de la salutation ; deux champs distincts MTN Money et Airtel Money (contrôle de format et refus de deux numéros identiques) ; espacement vertical de 24 px avant les badges numérotés ; bouton « Consulter le modèle du reçu » en haut à droite, avec aperçu intégré et téléchargement du PDF réel (mise en page, montants et QR code de vérification inclus) ; chaque reçu généré reste téléchargeable depuis son tableau.
- **Historique du responsable des opérations** : colonne « Heure » retirée du tableau ; les colonnes Opérations, Description, Date et Action sont conservées, ainsi que l'affichage mobile.
- **Ordre de mission — signatures** : la page 2 affiche les noms et prénoms exactement tels qu'ils ont été saisis, à la taille de police du modèle, ainsi que les tracés de signature électronique réellement enregistrés (agent, prestataire, responsable des opérations). La mention « Ordre envoyé » n'est jamais utilisée comme signature : elle ne désigne qu'une transmission.
- **Gestion des dates** : les nouvelles demandes et missions refusent une date de début passée et une date de fin antérieure ou égale au début, avec des messages explicites ; les dates historiques déjà enregistrées et renvoyées sans modification restent acceptées.
- **Backend** : migration `066_mtn_money_number.sql` (paramètre MTN Money et mise à jour du texte par défaut des instructions) ; endpoint `GET /receipts/model/pdf` ; validation partagée des dates dans `common/utils/date-validation.ts`.
- **Vérifications exécutées** : `npm run migrate` (066 appliquée), `npm run typecheck`, `npm run build` et `npm test` (**59/59**).

### Fonctionnement réel d'ALL BUSINESS — de la demande à la clôture

**Le client** crée sa demande, joint ses pièces, suit son évolution et répond aux demandes de complément. Après attribution, il consulte l'ordre de mission validé, choisit de payer 50 %, 100 % ou le solde, règle sur le numéro MTN Money ou Airtel Money officiel, transmet sa preuve, suit l'exécution, confirme la fin de la prestation (ou signale un incident) et télécharge ses reçus.

**Les responsables ALL BUSINESS** interviennent dans cet ordre :

1. **Centre d'appels (agent)** : qualifie la demande, vérifie le KYC, demande les compléments, signe le dossier et le transmet aux opérations.
2. **Responsable des opérations** : valide le dossier, attribue un prestataire dont le KYC est validé, prépare l'ordre de mission et suit le circuit de signature (prestataire → vérification des opérations → signature finale), puis supervise l'exécution, les incidents et la clôture.
3. **Responsable financier** : valide financièrement l'ordre, gère les deux numéros officiels, vérifie manuellement chaque preuve de paiement, confirme le montant réellement constaté, génère le reçu exact, puis pilote les reversements et la trésorerie.
4. **Prestataire** : accepte et signe l'ordre, attend la validation financière et la confirmation de l'acompte requis, exécute la mission, dépose ses preuves et termine.

**Règles de blocage** : aucun prestataire ne démarre sans validation financière de l'ordre et sans le paiement requis confirmé ; aucun reçu n'est émis sans vérification manuelle de la transaction ; chaque décision est horodatée, auditée et visible dans le suivi client.

Vérifications exécutées : `npm run migrate` (065 et 066 appliquées), `npm run typecheck`, `npm run build` et `npm test` (**59/59**).

### Recette du 7 décembre 2026 — 15 scénarios de bout en bout

Une campagne complète a été exécutée via l'API réelle avec 15 dossiers clients (particulier et entreprise), l'agent du centre d'appels, le responsable des opérations, le prestataire `prest@allbusiness` (mot de passe `allbusiness`, KYC validé) et le responsable financier. Elle couvre les rejets agent/opérations/finance, le retour d'un dossier à l'agent pour correction, le refus prestataire, la réaffectation, l'incident client, l'annulation, ainsi que quatre parcours de paiement : 50 %, 50 % + solde restant, 100 %, et 100 % avec reversement du prestataire et reçu.

Corrections de fond associées :

- notification du responsable des opérations dès le dépôt d'une demande (`request.created.ops`) ;
- imputation exacte des paiements sur les échéances acompte/solde et répartition du total encaissé ;
- spécialités et zones prestataire rattachées à `provider_profiles(id)` (inscription, annuaire, profil, assistant) ;
- migration `072_provider_profile_id_primary_key.sql` pour aligner les bases de test et de production ;
- calcul du dû prestataire corrigé (jointure `refunds` → `payments`) ;
- profil prestataire enrichi d'une synthèse professionnelle concise et router legacy `client/src/app/router.tsx` réparé.

Rapport détaillé : `RAPPORT_SCENARIOS_ALL_BUSINESS.pdf` (4 pages). Traces et harnais : `tmp/scenario/` (`run.mts`, `kyc-check.mts`, `collect.mts`, `report-pdf.cjs`, `results.json`, `report-data.json`). Vérifications : `npm run typecheck`, `npm run build`, `npm test` (**59/59**), reçu `AB-PAY-2026-00008` téléchargé en PDF (HTTP 200) et vérifié (`valid: true`).

### Recette du 8 décembre 2026 — vérifications complètes et corrections

Corrections appliquées pour rendre la plateforme entièrement fonctionnelle :

- **Routes introuvables corrigées** : redémarrage du backend (port 4000) avec les routes à jour ; l'endpoint `/admin/kyc-cases` et `/kyc/cases/:publicId/resume` sont désormais accessibles.
- **Comptes réactivés** : `agent.centre@allbusiness` et `agentkyc@allbusiness` réactivés et rôles `agent_call` réattribués.
- **KYC admin** : l'administrateur ne gère plus les KYC des clients/prestataires (gérés par l'agent du centre d'appel) ; l'onglet correspondant a été retiré de `AdminKycPage`.
- **Prestataires visibles par les clients** : le backend filtre désormais les prestataires pour ne renvoyer que ceux dont le KYC est validé et le compte actif (`GET /providers` et `GET /providers/:publicId`).
- **Logo de l'entreprise** : import du logo par défaut (`backend/assets/logo.jpg`) pour éviter les 404 sur `/settings/logo`.
- **Visibilité du mot de passe** : icône Eye/EyeOff ajoutée au changement de mot de passe dans `ClientProfilePage` (particulier et entreprise) et `ProviderProfilePage`.
- **Workflow des ventes** : documentation complète dans `WORKFLOW_VENTES.md` (commande → paiement vendeur → commission à ALL BUSINESS).

Vérifications : `npm run typecheck` ✅, `npm run build` ✅ (2662 modules), tests d'intégration **59/59**.

### Sauvegarde

```bash
npm run backup
# → storage/backups/all_business_AAAAMMJJ-HHMMSS.sql.gz
```

Le script utilise `mysqldump` (transaction unique, triggers, routines), compresse, puis contrôle
la taille et l'en-tête SQL avant d'annoncer le succès.

---

*Documentation mise à jour le 7 décembre 2026 à partir du code réel, des migrations, des seeds et
des tests exécutés. Toute évolution fonctionnelle doit mettre à jour ce README et le PDF de
synthèse.*
