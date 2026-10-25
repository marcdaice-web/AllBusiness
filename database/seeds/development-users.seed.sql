-- Seed : utilisateurs de développement uniquement (mot de passe dev : DevPass!2026)
-- À supprimer / à remplacer en production. Aucun mot de passe en clair ici : hash bcrypt uniquement.
SET @pwd := '$2a$10$y1HAKVQxF.3yOltwfIOu.O6dOHZLiHcJHlpyPdG1LFl47mAowc/7e';

INSERT IGNORE INTO users (public_id, account_type, first_name, last_name, business_name, email, phone, phone_verified_at, email_verified_at, password_hash, status)
VALUES
('U-DEV-ADMIN', 'internal', 'Admin', 'Principal', NULL, 'admin@allbusiness.dev', '+242000000001', NOW(), NOW(), @pwd, 'active'),
('U-DEV-OPS',   'internal', 'Rita',  'Ops',      NULL, 'ops@allbusiness.dev',  '+242000000002', NOW(), NOW(), @pwd, 'active'),
('U-DEV-KYC',   'internal', 'Koffi', 'KYC',      NULL, 'kyc@allbusiness.dev',  '+242000000003', NOW(), NOW(), @pwd, 'active'),
('U-DEV-FIN',   'internal', 'Aline', 'Finance',  NULL, 'finance@allbusiness.dev', '+242000000004', NOW(), NOW(), @pwd, 'active'),
('U-DEV-VAL',   'internal', 'Bruno', 'Valideur', NULL, 'validator@allbusiness.dev', '+242000000005', NOW(), NOW(), @pwd, 'active'),
('U-DEV-CLIENT','individual','Chloé','Mukendi',  NULL, 'client@allbusiness.dev', '+242000000006', NOW(), NOW(), @pwd, 'active'),
('U-DEV-PROV',  'provider', 'Papy',  'Nzaba',    'Atelier Papy', 'provider@allbusiness.dev', '+242000000007', NOW(), NOW(), @pwd, 'active');

-- Rôles internes
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r
WHERE u.public_id = 'U-DEV-ADMIN' AND r.code IN ('admin','admin_it');

INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r
WHERE u.public_id = 'U-DEV-OPS' AND r.code = 'ops_manager';

INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r
WHERE u.public_id = 'U-DEV-KYC' AND r.code = 'agent_kyc';

INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r
WHERE u.public_id = 'U-DEV-FIN' AND r.code IN ('agent_finance','accountant');

INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r
WHERE u.public_id = 'U-DEV-VAL' AND r.code = 'finance_validator';

INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r
WHERE u.public_id = 'U-DEV-CLIENT' AND r.code = 'client';

-- Démonstration : compte prestataire, KYC validé (règle R1 satisfaite)
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r
WHERE u.public_id = 'U-DEV-PROV' AND r.code = 'provider';

INSERT IGNORE INTO provider_profiles (user_id, legal_name, bio, status)
SELECT id, 'Atelier Papy — plomberie & électricité', 'Prestataire de démonstration', 'active'
FROM users WHERE public_id = 'U-DEV-PROV';

INSERT IGNORE INTO provider_specialties (provider_id, category_id)
SELECT p.user_id, c.id FROM provider_profiles p JOIN service_categories c
WHERE p.user_id = (SELECT id FROM users WHERE public_id = 'U-DEV-PROV')
  AND c.slug IN ('electricite','plomberie');

INSERT IGNORE INTO provider_service_areas (provider_id, area_name)
SELECT p.user_id, a.area FROM provider_profiles p
CROSS JOIN (SELECT 'Brazzaville — Moungali' AS area UNION SELECT 'Brazzaville — Poto-Poto') a
WHERE p.user_id = (SELECT id FROM users WHERE public_id = 'U-DEV-PROV');

INSERT IGNORE INTO kyc_cases (public_id, user_id, case_type, status, current_version, decided_at, decided_by)
SELECT 'KYC-DEV-PROV', id, 'provider', 'approved', 1, NOW(), (SELECT id FROM users WHERE public_id = 'U-DEV-KYC')
FROM users WHERE public_id = 'U-DEV-PROV';
