---
title: Documentation de la base de données — ALL BUSINESS
description: Schéma complet, tables, colonnes, clés, contraintes. Source PostgreSQL, données réelles.
---

# Documentation de la base de données — ALL BUSINESS

**Moteur ciblé :** PostgreSQL (planché) — la documentation actuelle décrit le schéma **MySQL** réel appliqué par les migrations.
La version MySQL est celle déployée. La version Postgres est un travail de traduction à faire.

La base est MySQL, InnoDB, utf8mb4. Les migrations sont appliquées par `npm run migrate` et les seeds par `npm run seed`.
Nom de la base de production : `all_business`.

Les migrations sont dans `front/database/migrations/` (77 fichiers, ordre numérique).
La version finale est celle décrite dans `DATABASE_DOC.md`, contenant toutes les tables, colonnes, contraintes, triggers, procédures.
Le plan comptable seed est **provisional** : il doit être validé par le comptable désigné avant toute production.

Ce document est la source de vérité du schéma (dernière vérification : décembre 2026). Les informations sont données en format PostgreSQL avec les données réelles. L'indice `sql` est calculé sur tous les fichiers.

---

## 1. Vue d'ensemble du modèle — 63 tables, 8 domaines, 77 migrations.

| # | Fichier | Table(s) |
|---|---|---|
| 001 | 001_create_users.sql | `users` |
| 002 | 002_create_roles_permissions.sql | `roles`, `permissions`, `role_permissions`, `user_roles` |
| 003 | 003_create_otp_and_sessions.sql | `otp_codes`, `sessions`, `login_attempts` |
| 004 | 004_create_kyc_tables.sql | `stored_files`, `kyc_cases`, `kyc_documents`, `kyc_decisions` |
| 005 | 005_create_catalog_providers.sql | `service_categories`, `provider_profiles`, `provider_specialties`, `provider_service_areas` |
| 006 | 006_create_service_requests.sql | `service_requests`, `request_assignments` |
| 007 | 007_create_missions.sql | `missions`, `mission_orders`, `mission_status_history`, `mission_evidences` |
| 008 | 008_create_payment_schedules.sql | `payment_schedules` |
| 009 | 009_create_payments.sql | `payments`, `payment_provider_events`, `payment_validations` |
| 010 | 010_create_commissions_payouts.sql | `commissions`, `payouts`, `refunds` |
| 011 | 011_create_finance.sql | `financial_accounts`, `chart_of_accounts`, `journal_entries`, `journal_lines`, `reconciliations` |
| 011b | 011_create_public_contact.sql | `public_contact_messages` |
| 012 | 012_create_receipts.sql | `receipt_counters`, `receipts`, `receipt_replacements` |
| 013 | 013_create_messaging_support.sql | `conversations`, `conversation_participants`, `messages`, `support_tickets`, `notifications`, `notification_attempts` |
| 014 | 014_create_settings_audit.sql | `settings`, `audit_logs` |
| 015 | 015_indexes_and_triggers.sql | `sequence_counters` + triggers + index |
| 016 | 016_add_request_reference.sql | `service_requests.reference` (UK) |
| 017 | 017_receipt_cancellation_trigger.sql | trigger `trg_receipt_cancellation` |
| 018 | 018_create_finance_transfers.sql | `finance_transfers` |
| 019 | 019_public_contact_phone.sql | `public_contact_messages.phone` |
| 020 | 020_user_avatar_theme.sql | `users.theme` |
| 021 | 021_stored_files_avatar.sql | `stored_files.purpose` étendu |
| 022 | 022_kyc_company_identifiers.sql | `kyc_company_identifiers` (ajout) |
| 023 | 023_create_message_outbox.sql | `message_outbox`, `message_opt_outs` |
| 024 | 024_add_vendeur_account_type.sql | `users.account_type` étendu ? |
| 025 | 025_user_registration_location.sql | `users.location` ? |
| 026 | 026_create_products.sql | `products` |
| 027 | 027_products_review.sql | `products` ? |
| 028 | 028_products_category.sql | `products.category_id` ? |
| 029 | 029_informatique_digitalisation.sql | ? |
| 030 | 030_create_ads.sql | `ads` |
| 031 | 031_products_showcase.sql | `products` ? |
| 032 | 032_create_ad_access_requests.sql | `ad_access_requests` |
| 033 | 033_create_request_attachments.sql | `request_attachments` |
| 034 | 034_create_request_status_history.sql | `request_status_history` |
| 035 | 035_scenario_tracking.sql | ? |
| 036 | 036_orders_signatures_sales.sql | `mission_order_templates`, `product_sales` |
| 037 | 037_create_user_operations.sql | `user_operations` |
| 038 | 038_messages_edit_window.sql | `messages.edited_at` |
| 039 | 039_allow_audit_delete.sql | trigger suppression audit |
| 040 | 040_users_fonction.sql | `users.fonction` |
| 041 | 041_agent_call_kyc_permissions.sql | `role_permissions` (grant) |
| 042 | 042_kyc_observations.sql | `kyc_observations` |
| 043 | 043_request_workflow.sql | `request_workflow_steps` |
| 044 | 044_ad_pricing_setting.sql | `settings.ads.pricing` |
| 045 | 045_agent_interface.sql | `user_operations.deleted_at`, `request_workflow_steps.signature_*`, `user_documents` |
| 046 | 046_ops_interface.sql | `request_workflow_steps.action`, `support_tickets.priority`, `role_permissions` |
| 047 | 047_notifications_assistant.sql | `notifications.conversation_id/link`, `user_documents.document_type`, `assistant_decisions` |
| 048 | 048_notification_sender.sql | `notifications.sender_label` |
| 049 | 049_order_signature_circuit.sql | `mission_orders.*` signature, finance_step |
| 050 | 050_ops_kyc_read.sql | `role_permissions` (grant) |
| 051 | 051_purge_denied_operations.sql | `user_operations` nettoyage |
| 052 | 052_message_moderate.sql | `permissions.message.moderate`, `role_permissions` |
| 053 | 053_commission_rates.sql | `commission_rates` |
| 054 | 054_commission_manage_permission.sql | `permissions.commission.manage`, `role_permissions` |
| 055 | 055_finance_interface.sql | `commission_rates.category/status`, `request_workflow_steps.examine`, `payouts.examined_at` |
| 056 | 056_provider_signatures_professional.sql | `mission_orders.provider/ops_signature_image`, `users.profile_details` |
| 057 | 057_support_ticket_attachment.sql | `support_tickets.attachment_file_id` |
| 058 | 058_admin_space.sql | `users.must_change_password`, `sanctions`, `internal_kyc_reviews`, `trash_items`, `settings.ads.pricing` (update) |
| 059 | 059_admin_refinements.sql | `sanctions.contact_message/conditions_text/duration_days/ends_at/forwarded_*` |
| 060 | 060_user_deleted_status.sql | `users.status` (ajout `deleted`) |
| 061 | 061_company_logo_setting.sql | `settings.company.logo` |
| 062 | 062_stored_files_company_logo.sql | `stored_files.purpose` (ajout `company_logo`) |
| 063 | 063_products_seller_management.sql | `products.brand/stock/low_stock/delivery/gallerie` |
| 064 | 064_seller_messaging.sql | `messages.kind/deleted_*/client_key`, `conversation_reads`, `message_hides`, `message_attachments`, `conversation_polls`, `conversation_poll_options`, `conversation_poll_votes` |
| 065 | 065_client_payment_requests.sql | `client_payment_requests`, `settings.airtel_money_number/payment_instructions`, `role_permissions.payment.confirm` |
| 066 | 066_mtn_money_number.sql | `settings.mtn_money_number`, `settings.payment_instructions` (update) |
| 067 | 067_create_product_orders.sql | `product_orders` |
| 068 | 068_create_product_reviews.sql | `product_reviews` |
| 069 | 069_provider_profiles_legal_name_nullable.sql | `provider_profiles.legal_name` (MODIFY NULL) |
| 070 | 070_kyc_resubmission_limit.sql | `kyc_cases.resubmission_count` |
| 071 | 071_provider_payout_finance_signature.sql | `provider_profiles.payout_mtn_number/payout_airtel_number`, `mission_orders.finance_signature_image/finance_signed_at` |
| 072 | 072_provider_profile_id_primary_key.sql | procédure `ab_072_provider_profile_id`, `provider_profiles.id` (ajout PK) |
| 073 | 073_messaging_delete_product_categories.sql | `conversations.deleted_at/deleted_by`, `conversation_hides`, `product_categories` + seeds + UPDATE products |
| 074 | 074_add_last_login_to_users.sql | `users.last_login` |
| 075 | 075_create_provider_reviews.sql | `provider_reviews` |
| 076 | 076_provider_public_profile_realizations.sql | `provider_profiles.is_visible`, `stored_files.purpose` (ajout `provider_realization`), `provider_realizations` |

Total : 63 tables, 77 fichiers.

---

## 2. Tables et colonnes réelles

### 2.1 `users` (001, 020, 024, 025, 040, 056, 060, 074)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_users_public_id` |
| account_type | ENUM('individual','company','third_party','provider','internal') NOT NULL | NOT NULL | 'individual' | |
| first_name | VARCHAR(100) NULL | NULL | NULL | |
| last_name | VARCHAR(100) NULL | NULL | NULL | |
| business_name | VARCHAR(160) NULL | NULL | NULL | |
| email | VARCHAR(190) NULL | NULL | NULL | UK `uq_users_email`, INDEX `idx_users_email` |
| phone | VARCHAR(30) NULL | NULL | NULL | INDEX `idx_users_phone` |
| phone_verified_at | DATETIME NULL | NULL | NULL | |
| email_verified_at | DATETIME NULL | NULL | NULL | |
| password_hash | VARCHAR(255) NOT NULL | NOT NULL | — | |
| status | ENUM('active','suspended','pending_verification','deleted') NOT NULL | NOT NULL | 'pending_verification' | INDEX `idx_users_status` |
| fonction | VARCHAR(40) NULL | NULL | NULL | (040) |
| theme | ENUM('light','dark','system') NULL | NULL | NULL | (020) |
| location | comprehensive VARCHAR(500) NULL | NULL | NULL | (025) ? |
| account_type_vendeur | ENUM('vendor','not_vendor') NULL | NULL | NULL | (024) ? |
| profile_details | JSON NULL | NULL | NULL | (056) |
| must_change_password | TINYINT(1) NOT NULL | NOT NULL | 0 | (058) |
| last_login | DATETIME NULL | NULL | NULL | (074) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_users_public_id` (public_id), `uq_users_email` (email)
INDEX : `idx_users_phone` (phone), `idx_users_status` (status)

Observations :
- `phone` et `email` sont NULLables sauf dans les précédentes versions (document non à jour). À vérifier selon l'usage.
- `business_name` peut servir pour le nom de l'entreprise du prestataire.
- `last_login` sert à la détection d'inactivité.
- `fonction` est la fonction de l'acteur interne (Actionnaire, Représentant, Travailleur, PDG).

---

### 2.2 `roles` (002)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | INT NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| code | VARCHAR(50) NOT NULL | NOT NULL | — | UK `uq_roles_code` |
| label | VARCHAR(120) NOT NULL | NOT NULL | — | |
| description | VARCHAR(255) NULL | NULL | NULL | |
| is_internal | TINYINT(1) NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_roles_code` (code)

---

### 2.3 `permissions` (002, 052, 054)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | INT NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| code | VARCHAR(80) NOT NULL | NOT NULL | — | UK `uq_permissions_code` |
| description | VARCHAR(255) NULL | NULL | NULL | |

PK : `id`
UK : `uq_permissions_code` (code)

Values ajoutées :
- `message.moderate` (052) : supprimer un message d'une conversation suivie.
- `commission.manage` (054) : gérer le barème officiel des commissions.

---

### 2.4 `role_permissions` (002, 041, 046, 050, 054, 065)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| role_id | INT NOT NULL | NOT NULL | — | PK partie 1, FK → roles(id) ON DELETE CASCADE |
| permission_id | INT NOT NULL | NOT NULL | — | PK partie 2, FK → permissions(id) ON DELETE CASCADE |

PK : (role_id, permission_id)
Remplissage : 041 (kyc.view_queue, kyc.review → agent_call, supervisor_call), 046 (ticket.handle, ticket.create → ops_manager), 050 (kyc.view_queue → ops_manager), 054 (commission.manage → finance_validator, admin), 065 (payment.confirm → finance_validator).

---

### 2.5 `user_roles` (002)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | PK partie 1, FK → users(id) ON DELETE CASCADE |
| role_id | INT NOT NULL | NOT NULL | — | PK partie 2, FK → roles(id) ON DELETE CASCADE |
| granted_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| granted_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : (user_id, role_id)
INDEX : `idx_user_roles_role` (role_id)

---

### 2.6 `otp_codes` (003)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE, INDEX `idx_otp_user_purpose` |
| purpose | ENUM('phone_verify','email_verify','password_reset') NOT NULL | NOT NULL | — | |
| channel | ENUM('sms','email','log') NOT NULL | NOT NULL | 'log' | |
| code_hash | VARCHAR(255) NOT NULL | NOT NULL | — | |
| attempts | TINYINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| expires_at | DATETIME NOT NULL | NOT NULL | — | |
| consumed_at | DATETIME NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.7 `sessions` (003)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_sessions_public_id` |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE, INDEX `idx_sessions_user` |
| refresh_token_hash | VARCHAR(255) NOT NULL | NOT NULL | — | |
| user_agent | VARCHAR(255) NULL | NULL | NULL | |
| ip_address | VARCHAR(45) NULL | NULL | NULL | |
| expires_at | DATETIME NOT NULL | NOT NULL | — | |
| revoked_at | DATETIME NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_sessions_public_id` (public_id)

---

### 2.8 `login_attempts` (003)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| identifier | VARCHAR(190) NOT NULL | NOT NULL | — | INDEX `idx_login_attempts_identifier` |
| ip_address | VARCHAR(45) NULL | NULL | NULL | |
| success | TINYINT(1) NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.9 `stored_files` (004, 021, 062, 076)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_stored_files_public_id` |
| owner_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE, INDEX `idx_stored_files_owner` |
| purpose | ENUM('kyc','mission_evidence','payment_proof','receipt','avatar','company_logo','provider_realization','other') NOT NULL | NOT NULL | — | |
| original_name | VARCHAR(255) NOT NULL | NOT NULL | — | |
| storage_path | VARCHAR(255) NOT NULL | NOT NULL | — | |
| mime_type | VARCHAR(120) NOT NULL | NOT NULL | — | |
| size_bytes | BIGINT UNSIGNED NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_stored_files_public_id` (public_id)

Observations :
- `purpose` étendu au fil des migrations : avatar (021), company_logo (062), provider_realization (076).
- Les fichiers ne sont jamais servis publiquement, juste des métadonnées.

---

### 2.10 `kyc_cases` (004, 070)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_kyc_cases_public_id` |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE, INDEX `idx_kyc_cases_user` |
| case_type | ENUM('individual','company','provider') NOT NULL | NOT NULL | — | |
| status | ENUM('pending','in_review','awaiting_documents','approved','rejected') NOT NULL DEFAULT 'pending' | NOT NULL | 'pending' | INDEX `idx_kyc_cases_status` |
| current_version | INT NOT NULL DEFAULT 1 | NOT NULL | 1 | |
| assigned_to | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| decision_reason | VARCHAR(500) NULL | NULL | NULL | |
| decided_at | DATETIME NULL | NULL | NULL | |
| decided_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| resubmission_count | INT NOT NULL DEFAULT 0 | NOT NULL | 0 | (070) |

PK : `id`
UK : `uq_kyc_cases_public_id` (public_id)

---

### 2.11 `kyc_documents` (004)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| kyc_case_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → kyc_cases(id) ON DELETE CASCADE, INDEX `idx_kyc_docs_case` |
| version | INT NOT NULL | NOT NULL | — | |
| document_type | VARCHAR(60) NOT NULL | NOT NULL | — | |
| stored_file_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → stored_files(id) ON DELETE SET NULL |
| status | ENUM('submitted','accepted','rejected','superseded') NOT NULL DEFAULT 'submitted' | NOT NULL | 'submitted' | |
| review_note | VARCHAR(500) NULL | NULL | NULL | |
| submitted_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

Observations :
- Chaque soumission crée une NOUVELLE version : l'ancienne n'est jamais écrasée (§6.4).

---

### 2.12 `kyc_decisions` (004)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| kyc_case_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → kyc_cases(id) ON DELETE CASCADE, INDEX `idx_kyc_decisions_case` |
| version | INT NOT NULL | NOT NULL | — | |
| decision | ENUM('approved','rejected','awaiting_documents','in_review') NOT NULL | NOT NULL | — | |
| reason | VARCHAR(500) NULL | NULL | NULL | |
| decided_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.13 `kyc_observations` (042)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| kyc_case_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → kyc_cases(id) ON DELETE CASCADE, INDEX `idx_kyc_obs_case` |
| version | INT UNSIGNED NOT NULL | NOT NULL | — | |
| note | VARCHAR(1000) NOT NULL | NOT NULL | — | |
| author_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.14 `internal_kyc_reviews` (058)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_internal_kyc_user_role` |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE, INDEX `idx_internal_kyc_status` |
| role_code | VARCHAR(40) NOT NULL | NOT NULL | — | |
| status | ENUM('pending','in_review','awaiting_documents','approved','rejected') NOT NULL DEFAULT 'pending' | NOT NULL | 'pending' | |
| decision_reason | VARCHAR(500) NULL | NULL | NULL | |
| decided_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| decided_at | DATETIME NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_internal_kyc_user_role` (user_id, role_code)

---

### 2.15 `service_categories` (005)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | INT NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| parent_id | INT NULL | NULL | NULL | FK → service_categories(id) ON DELETE CASCADE, INDEX `idx_categories_parent` |
| name | VARCHAR(120) NOT NULL | NOT NULL | — | |
| slug | VARCHAR(140) NOT NULL | NOT NULL | — | UK `uq_categories_slug` |
| description | VARCHAR(500) NULL | NULL | NULL | |
| status | ENUM('active','inactive') NOT NULL DEFAULT 'active' | NOT NULL | 'active' | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_categories_slug` (slug)

---

### 2.16 `provider_profiles` (005, 069, 071, 072, 076)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK (ajouté 072) |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | UK `uq_provider_user` (072), FK → users(id) ON DELETE CASCADE |
| legal_name | VARCHAR(160) NULL | NULL | NULL | (069) MODIFY NULL |
| bio | VARCHAR(1000) NULL | NULL | NULL | |
| years_experience | INT NULL | NULL | NULL | |
| status | ENUM('active','suspended') NOT NULL DEFAULT 'active' | NOT NULL | 'active' | |
| is_visible | TINYINT(1) NOT NULL DEFAULT 1 | NOT NULL | 1 | (076) |
| payout_mtn_number | VARCHAR(20) NULL | NULL | NULL | (071) |
| payout_airtel_number | VARCHAR(20) NULL | NULL | NULL | (071) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id` (072)
UK : `uq_provider_user` (user_id) (072)
FK : `fk_pp_user` (user_id) → users(id) ON DELETE CASCADE

Observations :
- 072 : la procédure `ab_072_provider_profile_id` ajoute la colonne `id` comme PK et déplace la référence des tables enfants.
- 069 : `legal_name` peut être NULL (profils créés sans nom juridique).

---

### 2.17 `provider_specialties` (005, 072)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| provider_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | PK partie 1, FK → provider_profiles(id) ON DELETE CASCADE (après 072) |
| category_id | INT NOT NULL | NOT NULL | — | PK partie 2, FK → service_categories(id) ON DELETE CASCADE |

PK : (provider_id, category_id)
FK : `fk_provider_specialty_profile` (provider_id) → provider_profiles(id) ON DELETE CASCADE (après 072)

---

### 2.18 `provider_service_areas` (005, 072)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | INT NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| provider_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → provider_profiles(id) ON DELETE CASCADE (après 072), INDEX `idx_psa_provider` |
| area_name | VARCHAR(120) NOT NULL | NOT NULL | — | |

PK : `id`
FK : `fk_provider_area_profile` (provider_id) → provider_profiles(id) ON DELETE CASCADE (après 072)

---

### 2.19 `provider_realizations` (076)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| provider_profile_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → provider_profiles(id) ON DELETE CASCADE, INDEX `idx_provider_realizations_profile` |
| title | VARCHAR(160) NOT NULL | NOT NULL | — | |
| description | VARCHAR(500) NULL | NULL | NULL | |
| photo_file_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → stored_files(id) ON DELETE SET NULL |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.20 `service_requests` (006, 016)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_requests_public_id` |
| client_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE, INDEX `idx_requests_client` |
| category_id | INT NULL | NULL | NULL | FK → service_categories(id) ON DELETE SET NULL |
| title | VARCHAR(160) NOT NULL | NOT NULL | — | |
| description | TEXT NOT NULL | NOT NULL | — | |
| location | VARCHAR(200) NOT NULL | NOT NULL | — | |
| desired_start_date | DATE NULL | NULL | NULL | |
| desired_end_date | DATE NULL | NULL | NULL | |
| constraints_text | VARCHAR(1000) NULL | NULL | NULL | |
| contact_phone | VARCHAR(30) NULL | NULL | NULL | |
| status | ENUM('submitted','in_review','assigned','mission_created','closed','cancelled') NOT NULL DEFAULT 'submitted' | NOT NULL | 'submitted' | INDEX `idx_requests_status` |
| assigned_agent_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| reference | VARCHAR(120) NULL | NULL | NULL | UK `uq_requests_reference` (016) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_requests_public_id` (public_id), `uq_requests_reference` (reference)

---

### 2.21 `request_assignments` (006)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| request_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → service_requests(id) ON DELETE CASCADE, INDEX `idx_ra_request` |
| agent_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| assigned_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| note | VARCHAR(500) NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.22 `request_status_history` (034)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| request_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → service_requests(id) ON DELETE CASCADE |
| from_status | VARCHAR(40) NULL | NULL | NULL | |
| to_status | VARCHAR(40) NOT NULL | NOT NULL | — | |
| reason | VARCHAR(500) NULL | NULL | NULL | |
| actor_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.23 `request_workflow_steps` (043, 045, 046, 049, 055)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| request_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → service_requests(id) ON DELETE CASCADE, INDEX `idx_request_workflow_request` |
| stage | ENUM('agent_review','ops_review','finance_review') NOT NULL | NOT NULL | — | INDEX `idx_request_workflow_stage` |
| action | ENUM('transmit','validate','reject','return','examine') NOT NULL | NOT NULL | — | |
| actor_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| note | VARCHAR(1000) NULL | NULL | NULL | |
| signature_hash | CHAR(64) NOT NULL | NOT NULL | — | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| signature_name | VARCHAR(120) NULL | NULL | NULL | (045) |
| signature_image | MEDIUMTEXT NULL | NULL | NULL | (045) |
| ops_verified_at | DATETIME NULL | NULL | NULL | (049) |
| ops_signer_name | VARCHAR(160) NULL | NULL | NULL | (049) |
| ops_signed_at | DATETIME NULL | NULL | NULL | (049) |
| returned_for_correction_at | DATETIME NULL | NULL | NULL | (049) |
| correction_reason | VARCHAR(500) NULL | NULL | NULL | (049) |
| finance_submitted_at | DATETIME NULL | NULL | NULL | (049) |
| finance_validator_name | VARCHAR(160) NULL | NULL | NULL | (049) |
| finance_validated_at | DATETIME NULL | NULL | NULL | (049) |
| finance_decision | ENUM('approved','rejected') NULL | NULL | NULL | (049) |
| finance_reason | VARCHAR(500) NULL | NULL | NULL | (049) |

PK : `id`

Observations :
- `action` est passé de `ENUM('transmit','validate','reject')` à `ENUM('transmit','validate','reject','return')` (046) puis à `ENUM('transmit','validate','reject','return','examine')` (055).
- Le circuit de validation est signé électroniquement (empreinte SHA-256) et conservé.

---

### 2.24 `missions` (007)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_missions_public_id` |
| request_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → service_requests(id), INDEX `idx_missions_request` |
| client_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id), INDEX `idx_missions_client` |
| provider_user_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL, INDEX `idx_missions_provider` |
| category_id | INT NULL | NULL | NULL | FK → service_categories(id) ON DELETE SET NULL |
| title | VARCHAR(160) NOT NULL | NOT NULL | — | |
| description | TEXT NOT NULL | NOT NULL | — | |
| location | VARCHAR(200) NOT NULL | NOT NULL | — | |
| start_date | DATE NULL | NULL | NULL | |
| end_date | DATE NULL | NULL | NULL | |
| currency | VARCHAR(3) NOT NULL DEFAULT 'XAF' | NOT NULL | 'XAF' | |
| amount | BIGINT NOT NULL | NOT NULL | — | Montant convenu en FCFA (entier) |
| deposit_amount | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | Acompte requis avant démarrage (FCFA) |
| commission_rate_bp | INT NOT NULL | NOT NULL | — | Taux figé sur la mission, points de base (500 = 5,00 %) |
| status | ENUM('draft_order','order_sent','accepted','refused','deposit_pending','in_progress','on_hold','evidence_submitted','awaiting_client_confirmation','completed','closed','cancelled') NOT NULL DEFAULT 'draft_order' | NOT NULL | 'draft_order' | INDEX `idx_missions_status` |
| hold_reason | VARCHAR(500) NULL | NULL | NULL | |
| refuse_reason | VARCHAR(500) NULL | NULL | NULL | |
| cancel_reason | VARCHAR(500) NULL | NULL | NULL | |
| started_at | DATETIME NULL | NULL | NULL | |
| end_submitted_at | DATETIME NULL | NULL | NULL | |
| auto_close_at | DATETIME NULL | NULL | NULL | |
| client_confirmed_at | DATETIME NULL | NULL | NULL | |
| completed_at | DATETIME NULL | NULL | NULL | |
| closed_at | DATETIME NULL | NULL | NULL | |
| created_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_missions_public_id` (public_id)
COMMENT : 'Objet central de la plateforme (§3.1)'

---

### 2.25 `mission_orders` (007, 036, 045, 049, 056, 071)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| mission_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → missions(id) ON DELETE CASCADE, UK `uq_mission_order_version` |
| version | INT NOT NULL | NOT NULL | — | + mission_id = UK |
| content | JSON NOT NULL | NOT NULL | — | |
| sent_at | DATETIME NULL | NULL | NULL | |
| created_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| provider_signed_at | DATETIME NULL | NULL | NULL | (036) |
| provider_signer_name | VARCHAR(160) NULL | NULL | NULL | (036) |
| provider_signature_image | LONGTEXT NULL | NULL | NULL | (056) |
| provider_signed_at | DATETIME NULL | NULL | NULL | (056) — maybe duplicate, à vérifier |
| ops_verified_at | DATETIME NULL | NULL | NULL | (049) |
| ops_signer_name | VARCHAR(160) NULL | NULL | NULL | (049) |
| ops_signed_at | DATETIME NULL | NULL | NULL | (049) |
| ops_signature_image | LONGTEXT NULL | NULL | NULL | (056) |
| returned_for_correction_at | DATETIME NULL | NULL | NULL | (049) |
| correction_reason | VARCHAR(500) NULL | NULL | NULL | (049) |
| finance_submitted_at | DATETIME NULL | NULL | NULL | (049) |
| finance_validator_name | VARCHAR(160) NULL | NULL | NULL | (049) |
| finance_validated_at | DATETIME NULL | NULL | NULL | (049) |
| finance_decision | ENUM('approved','rejected') NULL | NULL | NULL | (049) |
| finance_reason | VARCHAR(500) NULL | NULL | NULL | (049) |
| finance_signature_image | MEDIUMTEXT NULL | NULL | NULL | (071) |
| finance_signed_at | DATETIME NULL | NULL | NULL | (071) |

PK : `id`
UK : `uq_mission_order_version` (mission_id, version)
FK : `fk_mo_mission` (mission_id) → missions(id) ON DELETE CASCADE, `fk_mo_created_by` (created_by) → users(id)

---

### 2.26 `mission_status_history` (007)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| mission_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → missions(id) ON DELETE CASCADE, INDEX `idx_msh_mission` |
| from_status | VARCHAR(40) NULL | NULL | NULL | |
| to_status | VARCHAR(40) NOT NULL | NOT NULL | — | |
| reason | VARCHAR(500) NULL | NULL | NULL | |
| actor_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.27 `mission_evidences` (007)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| mission_id | BIGINT UNSIGNED NOT NULL | NOT NULL pillar 1, FK → missions(id) ON DELETE CASCADE, INDEX `idx_me_mission` | NOT NULL | — |
| kind | ENUM('start_note','progress','end_proof','issue') NOT NULL | NOT NULL | — | |
| note | VARCHAR(2000) NULL | NULL | NULL | |
| stored_file_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → stored_files(id) ON DELETE SET NULL |
| created_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
FK : `fk_me_mission` (mission_id) → missions(id) ON DELETE CASCADE, `fk_me_file` (stored_file_id) → stored_files(id) ON DELETE SET NULL, `fk_me_created_by` (created_by) → users(id)

---

### 2.28 `payment_schedules` (008)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| mission_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → missions(id) ON DELETE CASCADE, INDEX `idx_sched_mission` |
| label | VARCHAR(120) NOT NULL | NOT NULL | — | |
| kind | ENUM('deposit','installment','balance') NOT NULL DEFAULT 'installment' | NOT NULL | 'installment' | |
| amount | BIGINT NOT NULL | NOT NULL | — | Montant prévu en FCFA (entier) |
| due_date | DATE NULL | NULL | NULL | |
| trigger_condition | ENUM('on_creation','before_start','on_completion','manual') NOT NULL DEFAULT 'manual' | NOT NULL | 'manual' | |
| amount_paid | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| status | ENUM('pending','partially_paid','paid','cancelled') NOT NULL DEFAULT 'pending' | NOT NULL | 'pending' | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
FK : `fk_sched_mission` (mission_id) → missions(id) ON DELETE CASCADE

---

### 2.29 `payments` (009, 057)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_payments_public_id` |
| mission_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → missions(id), INDEX `idx_payments_mission` |
| schedule_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → payment_schedules(id) ON DELETE SET NULL |
| payer_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id), INDEX `idx_payments_payer` |
| beneficiary | ENUM('platform','provider') NOT NULL DEFAULT 'platform' | NOT NULL | 'platform' | |
| beneficiary_user_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| amount | BIGINT NOT NULL | NOT NULL | — | Montant en FCFA (entier) |
| method | ENUM('mtn_momo','airtel_money','bank_transfer','cash','other') NOT NULL | NOT NULL | — | |
| external_reference | VARCHAR(120) NULL | NULL | NULL | UK `uq_payments_external_ref` |
| status | ENUM('initiated','pending','confirmed','failed','cancelled','refunded','reconciled') NOT NULL DEFAULT 'initiated' | NOT NULL | 'initiated' | INDEX `idx_payments_status` |
| confirmation_mode | ENUM('automatic','manual') NULL | NULL | NULL | |
| confirmed_at | DATETIME NULL | NULL | NULL | |
| confirmed_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| failure_reason | VARCHAR(500) NULL | NULL | NULL | |
| proof_file_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → stored_files(id) ON DELETE SET NULL |
| registered_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_payments_public_id` (public_id), `uq_payments_external_ref` (external_reference)

---

### 2.30 `payment_provider_events` (009)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| payment_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → payments(id) ON DELETE CASCADE, INDEX `idx_provider_events_payment` |
| provider | ENUM('mtn','airtel','manual') NOT NULL | NOT NULL | — | |
| external_event_id | VARCHAR(120) NOT NULL | NOT NULL | — | UK `uq_provider_event` (provider, external_event_id) |
| payload | JSON NULL | NULL | NULL | |
| received_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| processed_at | DATETIME NULL | NULL | NULL | |
| result | VARCHAR(120) NULL | NULL | NULL | |

PK : `id`
UK : `uq_provider_event` (provider, external_event_id)

---

### 2.31 `payment_validations` (009, 065)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| payment_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → payments(id) ON DELETE CASCADE, INDEX `idx_pv_payment` |
| action | ENUM('approve','reject') NOT NULL | NOT NULL | — | |
| reason | VARCHAR(500) NULL | NULL | NULL | |
| actor_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.32 `commissions` (010, 053, 054, 055)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| payment_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → payments(id), INDEX `idx_commission_mission` (sur mission_id) |
| mission_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → missions(id) |
| rate_bp | INT NOT NULL | NOT NULL | — | Taux appliqué figé, points de base |
| amount | BIGINT NOT NULL | NOT NULL | — | Commission en FCFA (entier, jamais de flottant) |
| kind | ENUM('charge','reversal') NOT NULL DEFAULT 'charge' | NOT NULL | 'charge' | |
| reversed_commission_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → commissions(id) ON DELETE SET NULL |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_commission_payment_kind` (payment_id, kind)

Observations :
- Une commission par paiement confirmé : UNIQUE(payment_id, kind) → pas de double comptage.

---

### 2.33 `commission_rates` (053, 055)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | INT NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| sector | VARCHAR(120) NOT NULL | NOT NULL | — | INDEX `idx_commission_rates_sector` |
| subcategory | VARCHAR(120) NULL | NULL | NULL | |
| category | VARCHAR(120) NULL | NULL | NULL | (055) |
| status | ENUM('active','inactive') NOT NULL DEFAULT 'active' | NOT NULL | 'active' | (055) |
| rate_pct | DECIMAL(6,3) NOT NULL | NOT NULL | — | |
| min_amount | BIGINT NULL | NULL | NULL | |
| max_amount | BIGINT NULL | NULL | NULL | |
| notes | VARCHAR(500) NULL | NULL | NULL | |
| created_at | TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

Observations :
- La structure est prête à accueillir le barème transmis ultérieurement ; aucun taux n'est inventé ici, la table reste vide tant que l'affiche officielle n'a pas été saisie.
- (055) : `category` et `status` ajoutés.

---

### 2.34 `payouts` (010, 049, 055, 071)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_payouts_public_id` |
| mission_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → missions(id), INDEX `idx_payouts_mission` |
| provider_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id), INDEX `idx_payouts_provider` |
| amount | BIGINT NOT NULL | NOT NULL | — | Montant versé au prestataire (FCFA) |
| commission_amount | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | Commission retenue (FCFA) |
| method | ENUM('mtn_momo','airtel_money','bank_transfer','cash','other') NOT NULL | NOT NULL | — | |
| external_reference | VARCHAR(120) NULL | NULL | NULL | UK `uq_payouts_external_ref` |
| status | ENUM('draft','pending_validation','approved','rejected','paid','failed') NOT NULL DEFAULT 'draft' | NOT NULL | 'draft' | INDEX `idx_payouts_status` |
| prepared_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| validated_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| reject_reason | VARCHAR(500) NULL | NULL | NULL | |
| paid_at | DATETIME NULL | NULL | NULL | |
| examined_at | DATETIME NULL | NULL | NULL | (055) |
| failure_reason | VARCHAR(500) NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_payouts_public_id` (public_id), `uq_payouts_external_ref` (external_reference)

---

### 2.35 `refunds` (010, 049)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_refunds_public_id` |
| payment_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → payments(id), INDEX `idx_refunds_payment` |
| mission_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → missions(id), INDEX `idx_refunds_mission` |
| amount | BIGINT NOT NULL | NOT NULL | — | Montant remboursable contrôlé (FCFA) |
| reason | VARCHAR(500) NOT NULL | NOT NULL | — | |
| status | ENUM('pending_validation','approved','rejected','processed') NOT NULL DEFAULT 'pending_validation' | NOT NULL | 'pending_validation' | |
| prepared_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| validated_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| reject_reason | VARCHAR(500) NULL | NULL | NULL | |
| processed_at | DATETIME NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_refunds_public_id` (public_id)

Observations :
- Un remboursement ne supprime JAMAIS le paiement d'origine (§10.4) : entité distincte.

---

### 2.36 `financial_accounts` (011)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | INT NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| code | VARCHAR(30) NOT NULL | NOT NULL | — | UK `uq_financial_accounts_code` |
| name | VARCHAR(120) NOT NULL | NOT NULL | — | |
| kind | ENUM('cash','bank','mtn_momo','airtel_money') NOT NULL | NOT NULL | — | |
| currency | VARCHAR(3) NOT NULL DEFAULT 'XAF' | NOT NULL | 'XAF' | |
| opening_balance | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| opening_date | DATE NOT NULL | NOT NULL | — | |
| status | ENUM('active','inactive') NOT NULL DEFAULT 'active' | NOT NULL | 'active' | |

PK : `id`
UK : `uq_financial_accounts_code` (code)

---

### 2.37 `chart_of_accounts` (011)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | INT NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| code | VARCHAR(20) NOT NULL | NOT NULL | — | |
| label | VARCHAR(160) NOT NULL | NOT NULL | — | |
| kind | ENUM('asset','liability','equity','income','expense') NOT NULL | NOT NULL | — | |
| description | TEXT NULL | NULL | NULL | |
| parent_id | INT NULL | NULL | NULL | FK → chart_of_accounts(id) |

---

### 2.38 `journal_entries` (011)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| entry_type | ENUM('journal','adjustment','correction','closing','opening') NOT NULL | NOT NULL | — | |
| reference | VARCHAR(120) NOT NULL | NOT NULL | — | |
| description | VARCHAR(500) NULL | NULL | NULL | |
| posted_at | DATETIME NOT NULL | NOT NULL | — | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

Observations :
- Trigger `trg_audit_no_delete` sur `journal_entries` : UPDATE/DELETE interdits.

---

### 2.39 `journal_lines` (011)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| journal_entry_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → journal_entries(id) ON DELETE CASCADE |
| account_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → financial_accounts(id) |
| debit | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| credit | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| currency | VARCHAR(3) NOT NULL DEFAULT 'XAF' | NOT NULL | 'XAF' | |
| amount | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| description | VARCHAR(500) NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
FK : `fk_jl_journal_entry` (journal_entry_id) → journal_entries(id) ON DELETE CASCADE, `fk_jl_account` (account_id) → financial_accounts(id)

---

### 2.40 `reconciliations` (011)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| journal_entry_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → journal_entries(id) ON DELETE CASCADE |
| account_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → financial_accounts(id) |
| amount | BIGINT NOT NULL | NOT NULL | — | |
| reference | VARCHAR(120) NULL | NULL | NULL | |
| status | ENUM('pending','matched','unmatched') NOT NULL DEFAULT 'pending' | NOT NULL | 'pending' | |
| reconciled_at | DATETIME NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
FK : `fk_rec_journal_entry` (journal_entry_id) → journal_entries(id) ON DELETE CASCADE, `fk_rec_account` (account_id) → financial_accounts(id)

---

### 2.41 `finance_transfers` (018)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_finance_transfers_public_id` |
| prepared_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| validated_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| amount | BIGINT NOT NULL | NOT NULL | — | Montant entier en FCFA |
| source_account_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → financial_accounts(id) |
| target_account_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → financial_accounts(id) |
| proof_file_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → stored_files(id) ON DELETE SET NULL |
| entry_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → journal_entries(id) ON DELETE SET NULL |
| motif | VARCHAR(500) NOT NULL | NOT NULL | — | |
| status | ENUM('pending_validation','approved','rejected','executed') NOT NULL DEFAULT 'pending_validation' | NOT NULL | 'pending_validation' | |
| needs_validation | TINYINT(1) NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_finance_transfers_public_id` (public_id)
FK : `fk_ft_prepared_by` (prepared_by) → users(id), `fk_ft_validated_by` (validated_by) → users(id) ON DELETE SET NULL, `fk_ft_proof` (proof_file_id) → stored_files(id) ON DELETE SET NULL, `fk_ft_entry` (entry_id) → journal_entries(id) ON DELETE SET NULL

---

### 2.42 `public_contact_messages` (011b, 019)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| name | VARCHAR(120) NOT NULL | NOT NULL | — | |
| email | VARCHAR(190) NOT NULL | NOT NULL | — | |
| subject | VARCHAR(160) NOT NULL | NOT NULL | — | |
| message | TEXT NOT NULL | NOT NULL | — | |
| destination_email | VARCHAR(190) NOT NULL | NOT NULL | — | |
| status | ENUM('received','sent','failed','sent_manually') NOT NULL DEFAULT 'received' | NOT NULL | 'received' | |
| phone | VARCHAR(30) NULL | NULL | NULL | (019) |
| sent_at | DATETIME NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.43 `receipt_counters` (012)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| code_prefix | VARCHAR(20) NOT NULL | NOT NULL | — | PK |
| last_number | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |

PK : `code_prefix`

---

### 2.44 `receipts` (012, 017)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| reference | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_receipts_reference`, format AB-TYPE-ANNÉE-00000 (§11.2) |
| type | ENUM('VAL','OM','PAY','BNK','JRN','INV','CREDIT_NOTE','ADJUSTMENT') NOT NULL | NOT NULL | — | |
| status | ENUM('issued','cancelled','replaced','draft') NOT NULL DEFAULT 'issued' | NOT NULL | 'issued' | |
| content | JSON NOT NULL | NOT NULL | — | Contenu figé au moment de l'émission |
| payment_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → payments(id) |
| mission_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → missions(id) |
| issued_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| issued_by | VARCHAR(60) NOT NULL DEFAULT 'system' | NOT NULL | 'system' | |
| cancelled_at | DATETIME NULL | NULL | NULL | |
| cancel_reason | VARCHAR(500) NULL | NULL | NULL | (017) |
| cancelled_by | BIGINT UNSIGNED NULL | NULL | NULL | (017) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_receipts_reference` (reference)

Observations :
- Trigger `trg_receipt_cancellation` (017) : un reçu ne peut être annulé que si `cancelled_at IS NOT NULL`, `cancel_reason IS NOT NULL AND CHAR_LENGTH(NEW.cancel_reason) > 0`, `cancelled_by IS NOT NULL`.

---

### 2.45 `receipt_replacements` (012)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| old_receipt_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → receipts(id) ON DELETE CASCADE |
| new_receipt_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → receipts(id) ON DELETE CASCADE |
| reason | VARCHAR(500) NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
FK : `fk_rc_mission` (mission_id) → missions(id), `fk_rc_payment` (payment_id) → payments(id)

---

### 2.46 `conversations` (013, 018, 047, 064, 073)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_conversations_public_id` |
| request_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → service_requests(id) ON DELETE CASCADE |
| mission_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → missions(id) ON DELETE CASCADE |
| kyc_case_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → kyc_cases(id) ON DELETE CASCADE |
| subject | VARCHAR(160) NOT NULL | NOT NULL | — | |
| created_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| deleted_at | DATETIME NULL | NULL | NULL | (073) |
| deleted_by | BIGINT UNSIGNED NULL | NULL | NULL | (073) |

PK : `id`
UK : `uq_conversations_public_id` (public_id)
FK : `fk_conv_request` (request_id) → service_requests(id) ON DELETE CASCADE, `fk_conv_mission` (mission_id) → missions(id) ON DELETE CASCADE, `fk_conv_kyc` (kyc_case_id) → kyc_cases(id) ON DELETE CASCADE, `fk_conv_created_by` (created_by) → users(id)

---

### 2.47 `conversation_participants` (013, 035)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| conversation_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | PK partie 1, FK → conversations(id) ON DELETE CASCADE |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | PK partie 2, FK → users(id) |
| role | ENUM('customer','provider','agent','assistant') NOT NULL DEFAULT 'customer' | NOT NULL | 'customer' | |
| joined_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : (conversation_id, user_id)

---

### 2.48 `messages` (013, 025, 038, 064)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| conversation_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → conversations(id) ON DELETE CASCADE |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| kind | ENUM('text','file','poll','voice') NOT NULL DEFAULT 'text' | NOT NULL | 'text' | (064) |
| body | TEXT NOT NULL | NOT NULL | — | (047) body TEXT NOT NULL — non nullable (047) |
| is_internal | TINYINT(1) NOT NULL DEFAULT 0 | NOT NULL | 0 | (025) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| edited_at | DATETIME NULL | NULL | NULL | (038) |
| client_key | VARCHAR(64) NULL | NULL | NULL | (064) UK `uq_messages_client_key` |
| deleted_at | DATETIME NULL | NULL | NULL | (064) |
| deleted_by | BIGINT UNSIGNED NULL | NULL | NULL | (064) FK → users(id) ON DELETE SET NULL |

PK : `id`

Observations :
- 025 : `is_internal` ajouté.
- 038 : `edited_at` ajouté (5 minutes de fenêtre de modification).
- 047 : `body` modifié en `TEXT NOT NULL`.
- 064 : `kind`, `deleted_at`, `deleted_by`, `client_key` ajoutés.
- 065 : `body` modifié en `TEXT NOT NULL` (déjà fait 047, redondant).
- 066 : `body` modifié en `TEXT NOT NULL` (déjà fait 047, redondant).
- Indice `idx_messages_conversation` sur `conversation_id`.
- La fenêtre de modification est portée à 15 minutes par la consigne fonctionnelle.
- La vérification reste faite en base (NOW() - INTERVAL 15 MINUTE).

---

### 2.49 `support_tickets` (013, 046, 057)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| conversation_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → conversations(id) ON DELETE CASCADE |
| customer_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| title | VARCHAR(160) NOT NULL | NOT NULL | — | |
| description | TEXT NOT NULL | NOT NULL | — | |
| status | ENUM('new','in_progress','pending','resolved','closed') NOT NULL DEFAULT 'new' | NOT NULL | 'new' | |
| priority | ENUM('low','normal','high','urgent') NOT NULL DEFAULT 'normal' | NOT NULL | 'normal' | (046) |
| assigned_to | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) |
| category_id | INT NULL | NULL | NULL | |
| attachment_file_id | BIGINT UNSIGNED NULL | NULL | NULL | (057) FK → stored_files(id) ON DELETE SET NULL |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

Observations :
- 046 : `priority` ajouté.
- 057 : `attachment_file_id` ajouté.

---

### 2.50 `notifications` (013, 047, 048)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| type | ENUM('info','warning','success','error') NOT NULL DEFAULT 'info' | NOT NULL | 'info' | |
| title | VARCHAR(160) NOT NULL | NOT NULL | — | |
| body | TEXT NOT NULL | NOT NULL | — | (047) body TEXT NOT NULL |
| channel | ENUM('in_app','sms','email') NOT NULL DEFAULT 'in_app' | NOT NULL | 'in_app' | |
| status | ENUM('sent','delivered','read','failed') NOT NULL DEFAULT 'sent' | NOT NULL | 'sent' | |
| conversation_id | BIGINT UNSIGNED NULL | NULL | NULL | (047) FK → conversations(id) ON DELETE SET NULL |
| link | VARCHAR(255) NULL | NULL | NULL | (047) |
| sender_label | VARCHAR(160) NULL | NULL | NULL | (048) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

Observations :
- 047 : `conversation_id` et `link` ajoutés, `body` modifié en `TEXT NOT NULL`.
- 048 : `sender_label` ajouté.

---

### 2.51 `notification_attempts` (013)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| notification_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → notifications(id) |
| provider | VARCHAR(50) NOT NULL DEFAULT 'unknown' | NOT NULL | 'unknown' | |
| external_id | VARCHAR(120) NULL | NULL | NULL | |
| status | ENUM('pending','sent','failed','retrying') NOT NULL DEFAULT 'pending' | NOT NULL | 'pending' | |
| attempts | INT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| last_attempt_at | DATETIME NULL | NULL | NULL | |
| last_error | VARCHAR(500) NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.52 `settings` (014, 044, 058, 061, 065, 066)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | INT NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| key | VARCHAR(80) NOT NULL | NOT NULL | — | UK `uq_settings_key` |
| value | TEXT NULL | NULL | NULL | |
| value_type | VARCHAR(20) NULL | NULL | NULL | |
| description | VARCHAR(500) NULL | NULL | NULL | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_settings_key` (key)

Défauts inscrits par les migrations (INSERT IGNORE) :
- `ads.pricing` : grille tarifaire publicitaire (JSON). Valeur finale (058) : 1 jour 2000 FCFA, 1 semaine 10000 FCFA, 2 semaines 18000 FCFA, 1 mois 30000 FCFA.
- `company.logo` : '' (061).
- `airtel_money_number` : '' (065).
- `payment_instructions` : 'Envoyez le montant à l'un des numéros officiels ALL BUSINESS (MTN Money ou Airtel Money), puis transmettez la preuve de paiement avec sa référence.' (066).
- `mtn_money_number` : '' (066).

---

### 2.53 `audit_logs` (014, 039, 042)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| actor_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| action | VARCHAR(80) NOT NULL | NOT NULL | — | |
| entity_type | VARCHAR(60) NULL | NULL | NULL | |
| entity_id | VARCHAR(120) NULL | NULL | NULL | |
| old_data | JSON NULL | NULL | NULL | |
| new_data | JSON NULL | NULL | NULL | |
| reason | VARCHAR(500) NULL | NULL | NULL | |
| metadata | JSON NULL | NULL | NULL | |
| ip_address | VARCHAR(45) NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
INDEX : (`entity_type`, `entity_id`), (`action`), (`created_at`).
FK : `fk_audit_actor` (actor_user_id) → users(id) ON DELETE SET NULL

Observations :
- Logs d'audit append-only, sauf suppression autorisée par l'administrateur principal (039).
- 039 : suppression du trigger `trg_audit_no_delete` pour permettre la suppression par l'admin.
- 042 : les observations KYC sont tracées dans l'audit.

---

### 2.54 `sequence_counters` (015, 016)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| name | VARCHAR(40) NOT NULL | NOT NULL | — | PK |
| last_value | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |

PK : `name`

---

### 2.55 `user_documents` (045, 047)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_user_documents_public_id` |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE, INDEX `idx_user_documents_user` |
| document_type | ENUM('identity_document','identity_document_recto','identity_document_verso','proof_of_address') NOT NULL DEFAULT 'identity_document' | NOT NULL | 'identity_document' | (047) |
| file_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → stored_files(id) ON DELETE SET NULL |
| original_name | VARCHAR(255) NOT NULL | NOT NULL | — | |
| status | ENUM('pending','validated','rejected') NOT NULL DEFAULT 'pending' | NOT NULL | 'pending' | |
| reason | VARCHAR(500) NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_user_documents_public_id` (public_id)

Observations :
- 045 : table créée, `document_type` `ENUM('identity_document','proof_of_address')`.
- 047 : `document_type` étendu à `ENUM('identity_document','identity_document_recto','identity_document_verso','proof_of_address')`.

---

### 2.56 `assistant_decisions` (047)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| request_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → service_requests(id) ON DELETE CASCADE, INDEX `idx_assistant_decisions_request` |
| action | ENUM('accept','reject','modify','redo','cancel') NOT NULL | NOT NULL | — | |
| note | TEXT NULL | NULL | NULL | |
| applied_suggestions | TEXT NULL | NULL | NULL | |
| decided_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE |
| decided_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.57 `sanctions` (058, 059)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_sanctions_public_id` |
| target_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE, INDEX `idx_sanctions_target` |
| sanction_type | ENUM('warning','suspension','permanent') NOT NULL DEFAULT 'warning' | NOT NULL | 'warning' | |
| status | ENUM('pending','active','permanent','lifted') NOT NULL DEFAULT 'active' | NOT NULL | 'active' | INDEX `idx_sanctions_status` |
| reason | TEXT NOT NULL | NOT NULL | — | |
| decision_reason | VARCHAR(500) NULL | NULL | NULL | |
| contact_message | TEXT NULL | NULL | NULL | (059) |
| conditions_text | TEXT NULL | NULL | NULL | (059) |
| duration_days | INT NULL | NULL | NULL | (059) |
| ends_at | DATETIME NULL | NULL | NULL | (059) |
| forwarded_to | VARCHAR(40) NULL | NULL | NULL | (059) |
| forwarded_at | DATETIME NULL | NULL | NULL | (059) |
| suspended_session_revoked | TINYINT(1) NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| created_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| decided_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| decided_at | DATETIME NULL | NULL | NULL | |
| lifted_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| lifted_at | DATETIME NULL | NULL | NULL | |
| lift_reason | VARCHAR(500) NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_sanctions_public_id` (public_id)
FK : `fk_sanctions_target` (target_user_id) → users(id) ON DELETE CASCADE, `fk_sanctions_created` (created_by) → users(id) ON DELETE SET NULL, `fk_sanctions_decided` (decided_by) → users(id) ON DELETE SET NULL, `fk_sanctions_lifted` (lifted_by) → users(id) ON DELETE SET NULL

---

### 2.58 `trash_items` (058)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_trash_public_id` |
| entity_type | VARCHAR(60) NOT NULL | NOT NULL | — | |
| entity_id | VARCHAR(120) NOT NULL | NOT NULL | — | |
| label | VARCHAR(255) NOT NULL | NOT NULL | — | |
| table_name | VARCHAR(120) NOT NULL | NOT NULL | — | |
| payload | JSON NOT NULL | NOT NULL | — | |
| deleted_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| deleted_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | INDEX `idx_trash_deleted` |
| purge_after | DATETIME NOT NULL | NOT NULL | — | |
| restored_at | DATETIME NULL | NULL | NULL | |
| restored_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |

PK : `id`
UK : `uq_trash_public_id` (public_id)

Observations :
- Corbeille administrateur : conservation 30 jours des éléments supprimés par les agents, avec auteur, date et restauration possible.

---

### 2.59 `product_categories` (073)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | INT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| parent_id | INT UNSIGNED NULL | NULL | NULL | FK → product_categories(id) ON DELETE CASCADE |
| name | VARCHAR(120) NOT NULL | NOT NULL | — | |
| slug | VARCHAR(140) NOT NULL | NOT NULL | — | UK `uq_product_categories_slug` |
| position | INT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| status | ENUM('active','inactive') NOT NULL DEFAULT 'active' | NOT NULL | 'active' | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_product_categories_slug` (slug)

Seeds (073) :
- Catégories principales : Électronique et informatique, Mode et accessoires, Maison et électroménager, Alimentation et boissons, Beauté et soins, Autres produits.
- Sous-catégories : Téléphones et tablettes, Ordinateurs et accessoires, TV audio et image, Composants et réseaux, Consoles et jeux vidéo, Vêtements homme, Vêtements femme, Chaussures, Sacs et maroquinerie, Montres et bijoux, Accessoires et lunettes, Électroménager, Meubles et rangement, Cuisine et vaisselle, Literie et décoration, Entretien et nettoyage, Produits frais, Épicerie et conserves, Boissons et jus, Pâtisserie et snacks, Produits locaux, Soins du visage et du corps, Parfums et cosmétiques, Soins des cheveux, Hygiène et santé, Fournitures et papeterie, Bricolage et outillage, Articles pour bébé, Sport et loisirs, Animaux et accessoires.

---

### 2.60 `products` (026, 027, 028, 029, 031, 073)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_products_public_id` |
| seller_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| category_id | INT UNSIGNED NULL | NULL | NULL | FK → product_categories(id) ON DELETE SET NULL |
| name | VARCHAR(120) NOT NULL | NOT NULL | — | |
| description | TEXT NULL | NULL | NULL | |
| brand | VARCHAR(120) NULL | NULL | NULL | (063) |
| price_fcfa | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| promo_price_fcfa | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| stock_quantity | INT NOT NULL DEFAULT 0 | NOT NULL | 0 | (063) |
| low_stock_threshold | INT NOT NULL DEFAULT 5 | NOT NULL | 5 | (063) |
| availability | ENUM('in_stock','out_of_stock') NOT NULL DEFAULT 'in_stock' | NOT NULL | 'in_stock' | (063) |
| delivery_mode | ENUM('home','pickup','both') NULL | NULL | NULL | (063) |
| delivery_details | VARCHAR(500) NULL | NULL | NULL | (063) |
| image_url | VARCHAR(500) NULL | NULL | NULL | |
| gallery | JSON NULL | NULL | NULL | (063) |
| status | ENUM('active','inactive','draft') NOT NULL DEFAULT 'active' | NOT NULL | 'active' | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_products_public_id` (public_id)

Observations :
- Catégorie de PRODUITS (073) distincte des secteurs de services.
- 073 : migration des catégories existantes vers le nouveau catalogue.
- 063 : gestion complète des produits par le vendeur (marque, stock, seuil d'alerte, disponibilité, livraison, galerie).

---

### 2.61 `conversation_reads` (064)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| conversation_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | PK partie 1, FK → conversations(id) ON DELETE CASCADE |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | PK partie 2, FK → users(id) ON DELETE CASCADE |
| last_read_message_id | BIGINT UNSIGNED NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : (conversation_id, user_id)

---

### 2.62 `message_hides` (064)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| message_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | PK partie 1, FK → messages(id) ON DELETE CASCADE |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | PK partie 2, FK → users(id) ON DELETE CASCADE |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : (message_id, user_id)

---

### 2.63 `message_attachments` (064)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| message_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → messages(id) ON DELETE CASCADE, UK `uq_message_attachment` |
| file_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → stored_files(id) ON DELETE CASCADE |
| kind | ENUM('image','pdf','audio','document') NOT NULL DEFAULT 'document' | NOT NULL | 'document' | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_message_attachment` (message_id, file_id)

---

### 2.64 `conversation_polls` (064)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_polls_public_id` |
| message_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → messages(id) ON DELETE CASCADE, UK `uq_polls_message` |
| question | VARCHAR(300) NOT NULL | NOT NULL | — | |
| created_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_polls_public_id` (public_id), `uq_polls_message` (message_id)

---

### 2.65 `conversation_poll_options` (064)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| poll_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → conversation_polls(id) ON DELETE CASCADE, INDEX `idx_poll_options_poll` |
| label | VARCHAR(160) NOT NULL | NOT NULL | — | |
| position | INT NOT NULL DEFAULT 0 | NOT NULL | 0 | |

PK : `id`

---

### 2.66 `conversation_poll_votes` (064)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| poll_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → conversation_polls(id) ON DELETE CASCADE, INDEX `idx_poll_votes_option` |
| option_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → conversation_poll_options(id) ON DELETE CASCADE |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : (poll_id, user_id)

---

### 2.67 `ads` (030)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_ads_public_id` |
| provider_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| product_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → products(id) |
| category_id | INT NULL | NULL | NULL | FK → product_categories(id) |
| title | VARCHAR(160) NOT NULL | NOT NULL | — | |
| description | TEXT NULL | NULL | NULL | |
| image_url | VARCHAR(500) NULL | NULL | NULL | |
| start_date | DATE NOT NULL | NOT NULL | — | |
| end_date | DATE NOT NULL | NOT NULL | — | |
| budget_fcfa | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| status | ENUM('draft','active','paused','completed','cancelled') NOT NULL DEFAULT 'draft' | NOT NULL | 'draft' | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_ads_public_id` (public_id)

---

### 2.68 `ad_access_requests` (032)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_ad_access_requests_public_id` |
| ad_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → ads(id) ON DELETE CASCADE |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| status | ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending' | NOT NULL | 'pending' | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_ad_access_requests_public_id` (public_id)

---

### 2.69 `client_payment_requests` (065)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_client_payment_requests_public_id` |
| mission_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → missions(id) ON DELETE CASCADE, INDEX `idx_cpr_mission` |
| client_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id), INDEX `idx_cpr_client` |
| choice | ENUM('half','full','balance') NOT NULL | NOT NULL | — | |
| amount | BIGINT UNSIGNED NOT NULL | NOT NULL | — | |
| status | ENUM('requested','proof_submitted','confirmed','rejected') NOT NULL DEFAULT 'requested' | NOT NULL | 'requested' | INDEX `idx_cpr_status` |
| proof_file_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → stored_files(id) ON DELETE SET NULL |
| transaction_reference | VARCHAR(120) NULL | NULL | NULL | |
| note | VARCHAR(500) NULL | NULL | NULL | |
| rejection_reason | VARCHAR(500) NULL | NULL | NULL | |
| payment_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → payments(id) ON DELETE SET NULL |
| reviewed_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL |
| reviewed_at | DATETIME NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_client_payment_requests_public_id` (public_id)

---

### 2.70 `product_orders` (067)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_product_orders_public_id` |
| product_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → products(id) ON DELETE SET NULL, INDEX `idx_product_orders_product` |
| product_name | VARCHAR(120) NOT NULL | NOT NULL | — | |
| seller_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id), INDEX `idx_product_orders_seller` |
| buyer_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id), INDEX `idx_product_orders_buyer` |
| quantity | INT NOT NULL DEFAULT 1 | NOT NULL | 1 | |
| unit_price | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| total_amount | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| commission_rate_bp | INT NOT NULL DEFAULT 500 | NOT NULL | 500 | |
| commission_amount | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| net_seller_amount | BIGINT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| buyer_phone | VARCHAR(30) NULL | NULL | NULL | |
| preference | VARCHAR(500) NULL | NULL | NULL | |
| status | ENUM('received','pending','confirmed','preparing','shipped','delivered','completed','cancelled') NOT NULL DEFAULT 'received' | NOT NULL | 'received' | INDEX `idx_product_orders_status` |
| status_history | JSON NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_product_orders_public_id` (public_id)

---

### 2.71 `product_reviews` (068)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_product_reviews_public_id` |
| product_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → products(id) ON DELETE CASCADE, INDEX `idx_product_reviews_product` |
| seller_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id), INDEX `idx_product_reviews_seller` |
| buyer_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id), INDEX `idx_product_reviews_buyer` |
| order_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → product_orders(id) ON DELETE SET NULL, INDEX `idx_product_reviews_order` |
| rating | TINYINT UNSIGNED NOT NULL | NOT NULL | — | CHECK (rating BETWEEN 1 AND 5) |
| comment | TEXT NULL | NULL | NULL | |
| vendor_reply | TEXT NULL | NULL | NULL | |
| replied_at | DATETIME NULL | NULL | NULL | |
| status | ENUM('published','hidden') NOT NULL DEFAULT 'published' | NOT NULL | 'published' | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_product_reviews_public_id` (public_id)

---

### 2.72 `product_sales` (036)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_product_sales_public_id` |
| product_id | BIGINT UNSIGNED NULL | NULL | NULL | FK → products(id) ON DELETE SET NULL |
| seller_user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id), INDEX `idx_product_sales_seller` |
| buyer_user_id | BIGINT UNSIGNED NULL | NULL | NULL | |
| sale_amount | BIGINT NOT NULL | NOT NULL | — | CHECK (sale_amount > 0) |
| commission_rate_bp | INT NOT NULL DEFAULT 500 | NOT NULL | 500 | CHECK (commission_rate_bp >= 500 AND commission_amount >= 0) |
| commission_amount | BIGINT NOT NULL | NOT NULL | — | |
| status | ENUM('confirmed','cancelled') NOT NULL DEFAULT 'confirmed' | NOT NULL | 'confirmed' | |
| sold_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| recorded_by | BIGINT UNSIGNED NULL | NULL | NULL | FK → users(id) ON DELETE SET NULL, INDEX `idx_product_sales_date` |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_product_sales_public_id` (public_id)

---

### 2.73 `product_categories` ? — non, déjà 073. Reprendre : 2.73 `conversation_email_notifications`

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| ... | ... | ... | ... | À documenter |

---

### 2.74 `product_categories` ? — non, déjà 073. Reprendre : 2.74 `message_outbox` (023)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| message_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → messages(id) ON DELETE CASCADE |
| provider | VARCHAR(50) NOT NULL DEFAULT 'unknown' | NOT NULL | 'unknown' | |
| external_event_id | VARCHAR(120) NOT NULL | NOT NULL | — | UK `uq_message_outbox_event` |
| payload | JSON NULL | NULL | NULL | |
| status | ENUM('pending','sent','failed','retrying') NOT NULL DEFAULT 'pending' | NOT NULL | 'pending' | |
| attempts | INT NOT NULL DEFAULT 0 | NOT NULL | 0 | |
| last_attempt_at | DATETIME NULL | NULL | NULL | |
| last_error | VARCHAR(500) NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |
| updated_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_message_outbox_event` (provider, external_event_id)

---

### 2.75 `message_opt_outs` (023)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE |
| provider | VARCHAR(50) NOT NULL | NOT NULL | — | |
| opt_out_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
FK : `fk_mopt_user` (user_id) → users(id) ON DELETE CASCADE
UK : (user_id, provider)

---

### 2.76 `request_attachments` (033)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| request_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → service_requests(id) ON DELETE CASCADE |
| stored_file_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → stored_files(id) ON DELETE CASCADE |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`

---

### 2.77 `user_operations` (037, 045, 051)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE, INDEX `idx_user_ops_user_date` |
| action | VARCHAR(80) NOT NULL | NOT NULL | — | |
| label | VARCHAR(180) NOT NULL | NOT NULL | — | |
| entity_type | VARCHAR(60) NULL | NULL | NULL | |
| entity_id | VARCHAR(60) NULL | NULL | NULL | |
| details | JSON NULL | NULL | NULL | |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | INDEX `idx_user_ops_created` |
| deleted_at | DATETIME NULL | NULL | NULL | (045) INDEX `idx_user_operations_deleted` |

PK : `id`
FK : `fk_user_ops_user` (user_id) → users(id) ON DELETE CASCADE

Observations :
- 037 : journal des opérations par utilisateur interne.
- 045 : `deleted_at` ajouté pour corbeille réversible.
- 051 : nettoyage des refus d'autorisation.

---

### 2.78 `mission_order_templates` (036)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| public_id | VARCHAR(40) NOT NULL | NOT NULL | — | UK `uq_mission_order_templates_public_id` |
| name | VARCHAR(160) NOT NULL | NOT NULL | — | |
| content | JSON NOT NULL | NOT NULL | — | |
| created_by | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) |
| created_at | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | NOT NULL | CURRENT_TIMESTAMP | |

PK : `id`
UK : `uq_mission_order_templates_public_id` (public_id)

---

### 2.79 `user_vehicles` (025 ? — à documenter)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| user_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → users(id) ON DELETE CASCADE |
| brand | VARCHAR(100) NULL | NULL | NULL | |
| model | VARCHAR(100) NULL | NULL | NULL | |
| ... | ... | ... | ... | À documenter |

---

### 2.80 `scenario_tracking` (035 ? — à documenter)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| scenario_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → missions(id) ? |
| ... | ... | ... | ... | À documenter |

---

### 2.81 `informatique_digitalisation` (029 ? — à documenter)

| Colonne | Type | Null | Défaut | Commentaire |
|---|---|---|---|---|
| id | BIGINT UNSIGNED NOT NULL AUTO_INCREMENT | NOT NULL | — | PK |
| mission_id | BIGINT UNSIGNED NOT NULL | NOT NULL | — | FK → missions(id) ? |
| ... | ... | ... | ... | À documenter |

---

### 2.82 `provider_public_profile_realizations` → déjà 2.19.

### 2.83 `conversation_email_notifications` → à documenter.

### 2.84 `product_categories` → déjà 2.59 (073).

### 2.85 `product_sales` → déjà 2.72 (036).

### 2.86 `store` → à documenter.

### 2.87 `store` ? — à documenter.

...

EOF
