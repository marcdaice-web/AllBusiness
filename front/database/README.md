# Base de données ALL BUSINESS

Moteur : **MySQL** (migrations versionnées appliquées par `npm run migrate`, suivi dans
`schema_migrations`). Les seeds sont appliqués par `npm run seed`.

## Mapping document de conception → fichiers retenus

Le document propose 001→028 en « découpage logique, pas une obligation » (§18.4) :
les tables ont été regroupées par domaine cohérent sans changer les responsabilités.

| Fichiers du document | Fichier retenu | Tables |
|---|---|---|
| 001 | 001_create_users.sql | users |
| 002, 003 | 002_create_roles_permissions.sql | roles, permissions, role_permissions, user_roles |
| 004 | 003_create_otp_and_sessions.sql | otp_codes, sessions, login_attempts |
| 005 | 004_create_kyc_tables.sql | kyc_cases, kyc_documents, kyc_decisions, stored_files |
| 006, 007 | 005_create_catalog_providers.sql | service_categories, provider_profiles, provider_specialties, provider_service_areas |
| 008 | 006_create_service_requests.sql | service_requests, request_assignments |
| 009, 010, 011 | 007_create_missions.sql | missions, mission_orders, mission_status_history, mission_evidences |
| 012 | 008_create_payment_schedules.sql | payment_schedules |
| 013, 014 | 009_create_payments.sql | payments, payment_provider_events, payment_validations |
| 015, 016 | 010_create_commissions_payouts.sql | commissions, payouts, refunds |
| 017, 018, 019, 020, 021 | 011_create_finance.sql | financial_accounts, chart_of_accounts, journal_entries, journal_lines, reconciliations |
| 022 | 012_create_receipts.sql | receipts, receipt_counters, receipt_replacements |
| 023, 024, 025 | 013_create_messaging_support.sql | conversations, messages, support_tickets, notifications, notification_attempts |
| 026, 027 | 014_create_settings_audit.sql | settings, audit_logs |
| 028 | 015_indexes_and_triggers.sql | index + **triggers d'immutabilité** (journal et reçus) |

## Invariants garantis par le schéma

- Montants en `BIGINT` (FCFA, entiers — jamais de virgule flottante).
- `payments.external_reference` **UNIQUE** → anti-doublon de transaction externe.
- `receipts.reference` **UNIQUE** → numérotation continue `AB-TYPE-ANNÉE-00000`.
- Triggers `SIGNAL SQLSTATE` : UPDATE/DELETE interdits sur `journal_entries`,
  `journal_lines`, `receipts` (corrections = écritures inverses / annulations liées).
- Clés étrangères + index sur toutes les références de domaine.

Le plan comptable seed est marqué **provisional** : il doit être validé par le comptable
désigné (§12.3) avant toute production.
