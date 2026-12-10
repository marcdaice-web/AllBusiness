# ALL BUSINESS — Architecture retenue

> Étape 1 (arborescence) du plan de réalisation. Analyse produite par **Freebuff**.

## 1. Principes

- Monolithe modulaire : `frontend/`, `backend/`, `database/` séparés ; modules backend par domaine.
- Le frontend affiche et saisit ; le backend applique règles, permissions et transitions ; la base
  conserve (clés étrangères, contraintes, triggers d'immutabilité).
- Un module n'écrit jamais directement dans les tables d'un autre module : il appelle son service.
- Montants en BIGINT FCFA, calculs entiers côté serveur.
- Adaptés : chaque module suit le découpage `routes / service / repository / schema` (Zod).
  Le contrôleur est fusionné au service (fonctions thin dans les routes) : même séparation des
  responsabilités, moins de fichiers vides — choix expliqué ici conformément à la section 18.

## 2. Arborescence générale

```
all-business/
├── frontend/            # React + TS + Vite (HTML5/CSS3)
├── backend/             # Node + TS + Express, API REST /api/v1
├── database/            # migrations SQL, seeds, docs schéma
├── shared/              # enums et types partagés (aucun secret)
├── tests/               # tests d'intégration transversaux
├── docs/                # analyse, architecture, API, sécurité, décisions
├── scripts/             # migrate.ts, seed.ts, dev.sh, test.sh
├── infrastructure/      # compose.yaml (MySQL), checklist déploiement
├── package.json         # workspaces npm
├── .env.example
└── README.md
```

## 3. Backend (`backend/src/`)

```
server.ts app.ts
config/      env.ts (validation Zod) database.ts
common/
  errors/    app-error.ts
  middlewares/ request-id authenticate authorize validate rate-limit
              upload error-handler not-found
  utils/     logger(structuré) money pagination reference-generator jwt password
modules/     auth users catalog kyc providers requests missions
             payments payouts finance receipts dashboard
             support notifications settings audit
```

Chaque module : `*.routes.ts` (transport + validation), `*.service.ts` (règles métier,
transitions, transactions SQL), `*.repository.ts` (requêtes SQL du domaine),
`*.schema.ts` (schémas Zod).

## 4. Frontend (`frontend/src/`)

```
main.tsx App.tsx
app/       router.tsx guards.tsx
api/       client.ts (HTTP centralisé + JWT) endpoints.ts
auth/      AuthContext.tsx
components/ ui/ (Button Input Select Badge Alert Spinner Modal DataTable)
            layout/ (DashboardLayout Sidebar Header)
styles/    variables.css global.css layout.css
features/  auth/LoginPage RegisterPage
           dashboard/DashboardPage
           requests/RequestsPage RequestDetailPage
           missions/MissionsPage MissionDetailPage
           payments/PaymentsPage
           kyc/KycPage receipts/ReceiptsPage
           admin/UsersPage SettingsPage
           public/HomePage
```

## 5. Base de données (`database/`)

`migrations/` versionnées 001→012 (découpage logique du document consolidé,
mapping document → fichiers dans `database/README.md`), `seeds/` (rôles, permissions,
rôles↔permissions, catalogue, paramètres, utilisateurs de développement), triggers
d'immutabilité sur `journal_entries`, `journal_lines`, `receipts`.

## 6. Tests (`tests/`)

`setup.ts` (base `all_business_test`, migrations, teardown), puis :
`authentication`, `permissions`, `kyc`, `missions`, `payments`, `finance`, `receipts`
— exécutés par Vitest + Supertest contre MySQL réel.
