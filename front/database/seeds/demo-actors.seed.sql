-- Comptes de démonstration complémentaires + données représentatives.
-- Idempotent : INSERT IGNORE sur public_id fixes. Mot de passe dev : allbusiness.

-- Agent du centre d'appels
INSERT IGNORE INTO users (public_id, account_type, first_name, last_name, email, phone, phone_verified_at, email_verified_at, password_hash, status)
VALUES ('U-DEV-AGENT', 'internal', 'Daniel', 'Ngoma', 'agent@allbusiness.dev', '+242000000008', NOW(), NOW(), '$2a$10$Rzz8JwpPDcw0eXPDG8yW4eyKke4lUF0r6dxs4ayUIGt7aW.Z5e54e', 'active');
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r WHERE u.public_id = 'U-DEV-AGENT' AND r.code = 'agent_call';

-- Superviseur du centre d'appels
INSERT IGNORE INTO users (public_id, account_type, first_name, last_name, email, phone, phone_verified_at, email_verified_at, password_hash, status)
VALUES ('U-DEV-SUP', 'internal', 'Sylvie', 'Bonga', 'supervisor@allbusiness.dev', '+242000000009', NOW(), NOW(), '$2a$10$Rzz8JwpPDcw0eXPDG8yW4eyKke4lUF0r6dxs4ayUIGt7aW.Z5e54e', 'active');
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r WHERE u.public_id = 'U-DEV-SUP' AND r.code = 'supervisor_call';

-- (29/10) Rôles direction et auditeur supprimés du cahier des charges : aucun compte de démo.

-- RÉTABLIS le 03/11 : Responsable des opérations (§4.9) et Responsable financier (§4.11).
INSERT IGNORE INTO users (public_id, account_type, first_name, last_name, email, phone, phone_verified_at, email_verified_at, password_hash, status)
VALUES ('U-DEV-OPS', 'internal', 'Olivier', 'Mabiala', 'ops@allbusiness.dev', '+242000000010', NOW(), NOW(), '$2a$10$Rzz8JwpPDcw0eXPDG8yW4eyKke4lUF0r6dxs4ayUIGt7aW.Z5e54e', 'active'),
       ('U-DEV-VAL', 'internal', 'Viviane', 'Loemba', 'validation@allbusiness.dev', '+242000000011', NOW(), NOW(), '$2a$10$Rzz8JwpPDcw0eXPDG8yW4eyKke4lUF0r6dxs4ayUIGt7aW.Z5e54e', 'active');
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r
WHERE u.public_id = 'U-DEV-OPS' AND r.code = 'ops_manager';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r
WHERE u.public_id = 'U-DEV-VAL' AND r.code = 'finance_validator';

-- Publicités de démonstration (module du 03/11) : une PUBLIÉE à la vitrine,
-- une EN VALIDATION après paiement simulé. Références SIMUL-* : démonstration uniquement.
INSERT IGNORE INTO ads (public_id, reference, owner_user_id, title, message, ad_type, target_sector, duration_days, amount_fcfa, status, paid_at, payment_method, payment_reference)
SELECT 'AD-DEV-001', 'PUB-2026-DEMO1', e.id, 'BCG Services SARL — materiel informatique',
       'Ordinateurs portables, imprimantes et accessoires disponibles chez BCG Services : livraison à Brazzaville, devis gratuit sous 24 h.',
       'banner', NULL, 7, 10000, 'published', NOW(), NULL, NULL
FROM users e WHERE e.public_id = 'U-DEV-ENTP'
  AND NOT EXISTS (SELECT 1 FROM ads WHERE public_id = 'AD-DEV-001');
UPDATE ads SET starts_at = NOW(), ends_at = DATE_ADD(NOW(), INTERVAL 7 DAY)
WHERE public_id = 'AD-DEV-001' AND ends_at IS NULL;

INSERT IGNORE INTO ads (public_id, reference, owner_user_id, title, message, ad_type, target_sector, duration_days, amount_fcfa, status, paid_at, payment_method, payment_reference)
SELECT 'AD-DEV-002', 'PUB-2026-DEMO2', e.id, 'Formation bureautique pour entreprises',
       'Sessions de formation Excel et Word au siège ou en visio : des groupes de 5 à 15 personnes, attestation délivrée.',
       'targeted', 'Informatique et digitalisation', 30, 30000, 'awaiting_review', NOW(), 'MTN', 'SIMUL-MTN-SEED-DEMO2'
FROM users e WHERE e.public_id = 'U-DEV-ENTP'
  AND NOT EXISTS (SELECT 1 FROM ads WHERE public_id = 'AD-DEV-002');
INSERT IGNORE INTO users (public_id, account_type, first_name, last_name, business_name, email, phone, phone_verified_at, email_verified_at, password_hash, status)
VALUES ('U-DEV-ENTP', 'company', 'Grâce', 'Ikobo', 'BCG Services SARL', 'entreprise@allbusiness.dev', '+242000000012', NOW(), NOW(), '$2a$10$Rzz8JwpPDcw0eXPDG8yW4eyKke4lUF0r6dxs4ayUIGt7aW.Z5e54e', 'active');
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r WHERE u.public_id = 'U-DEV-ENTP' AND r.code = 'client_company';

-- Dossier KYC en attente pour le client entreprise (montre la file de l'agent KYC)
INSERT IGNORE INTO kyc_cases (public_id, user_id, case_type, status, current_version)
SELECT 'KYC-DEV-ENTP', id, 'company', 'pending', 1 FROM users WHERE public_id = 'U-DEV-ENTP';

-- Variante entreprise (§6.2) : identifiants d'entreprise réalistes sur le dossier de démonstration.
UPDATE kyc_cases
SET rccm = 'CG/BRA/23 B 45871', niu = 'M2023112200417'
WHERE public_id = 'KYC-DEV-ENTP' AND (rccm IS NULL OR niu IS NULL);

-- Demandes de démonstration au nom du client particulier, statuts variés.
INSERT IGNORE INTO service_requests (public_id, reference, client_user_id, category_id, title, description, location, desired_start_date, desired_end_date, status, contact_phone)
SELECT 'REQ-DEMO-001', 'REQ-DEMO-001', c.id, cat.id,
       'Diagnostic et remise en état de l\'installation électrique',
       'Coupures répétées du tableau électrique, deux prises hors service. Besoin d\'un diagnostic complet puis de la remise en état, pièces simples incluses dans le devis.',
       'Brazzaville — Moungali', CURDATE(), DATE_ADD(CURDATE(), INTERVAL 5 DAY), 'submitted', '+242060000001'
FROM users c JOIN service_categories cat ON cat.slug = 'electricite'
WHERE c.public_id = 'U-DEV-CLIENT'
  AND cat.id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM service_requests WHERE public_id = 'REQ-DEMO-001');

INSERT IGNORE INTO service_requests (public_id, reference, client_user_id, category_id, title, description, location, desired_start_date, desired_end_date, status, contact_phone)
SELECT 'REQ-DEMO-002', 'REQ-DEMO-002', c.id, cat.id,
       'Nouvelle prise d\'eau cuisine + fuite sous l\'évier',
       'Fuite lente sous l\'évier de la cuisine et ajout d\'une prise d\'eau pour un lave-vaisselle à venir. Accès facile, immeuble R+2 avec ascenseur.',
       'Brazzaville — Poto-Poto', DATE_ADD(CURDATE(), INTERVAL 3 DAY), DATE_ADD(CURDATE(), INTERVAL 6 DAY), 'in_review', '+242060000001'
FROM users c JOIN service_categories cat ON cat.slug = 'plomberie'
WHERE c.public_id = 'U-DEV-CLIENT'
  AND cat.id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM service_requests WHERE public_id = 'REQ-DEMO-002');

INSERT IGNORE INTO service_requests (public_id, reference, client_user_id, category_id, title, description, location, desired_start_date, desired_end_date, status, contact_phone)
SELECT 'REQ-DEMO-003', 'REQ-DEMO-003', e.id, cat.id,
       'Nettoyage complet des bureaux après travaux',
       'Nettoyage de fin de chantier sur 3 étages : dépoussiérage, vitres intérieures, décapage sols bahuta. Eau et électricité disponibles sur place.',
       'Pointe-Noire — Centre-ville', DATE_ADD(CURDATE(), INTERVAL 7 DAY), DATE_ADD(CURDATE(), INTERVAL 9 DAY), 'assigned', '+242060000002'
FROM users e JOIN service_categories cat ON cat.slug = 'menage'
WHERE e.public_id = 'U-DEV-ENTP'
  AND cat.id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM service_requests WHERE public_id = 'REQ-DEMO-003')
  AND EXISTS (SELECT 1 FROM roles r WHERE r.code = 'agent_call');

-- Reprise : toute demande sans référence reçoit son identifiant public (§8.1, cohérence migration 016).
UPDATE service_requests SET reference = public_id WHERE reference IS NULL;

-- Traces d'affectation cohérentes pour les demandes déjà affectées de la démo.
INSERT IGNORE INTO request_assignments (request_id, agent_id, assigned_by, note)
SELECT r.id, a.id, ad.id, 'Prise en charge de la démo — diagnostic à affiner avec le prestataire'
FROM service_requests r
JOIN users a ON a.public_id = 'U-DEV-AGENT'
JOIN users ad ON ad.public_id = 'U-DEV-ADMIN'
WHERE r.public_id = 'REQ-DEMO-003'
  AND NOT EXISTS (SELECT 1 FROM request_assignments WHERE request_id = r.id AND agent_id = a.id);

-- Harmonisation idempotente des mots de passe (consigne de session : allbusiness).
UPDATE users SET password_hash = '$2a$10$Rzz8JwpPDcw0eXPDG8yW4eyKke4lUF0r6dxs4ayUIGt7aW.Z5e54e'
WHERE public_id IN ('U-DEV-AGENT','U-DEV-SUP','U-DEV-ENTP','U-DEV-OPS','U-DEV-VAL','U-DEV-ADMIN','U-DEV-KYC','U-DEV-FIN','U-DEV-CLIENT','U-DEV-PROV','U-DEV-VEND');
