-- Comptes de démonstration — consigne du 06/11/2026.
-- Identifiants EXACTS demandés, mot de passe commun : allbusiness.
-- Idempotent : INSERT IGNORE sur des public_id fixes, rôles rejouables.

SET @pwd := '$2a$10$Rzz8JwpPDcw0eXPDG8yW4eyKke4lUF0r6dxs4ayUIGt7aW.Z5e54e';

INSERT IGNORE INTO users (public_id, account_type, first_name, last_name, business_name, email, phone, phone_verified_at, email_verified_at, password_hash, status)
VALUES
('U-DEMO-ADMIN',  'internal',   'Admin',    'Principal',  NULL,                    'admin@allbusiness',              '+242060000101', NOW(), NOW(), @pwd, 'active'),
('U-DEMO-AGC',    'internal',   'Daniel',   'Ngoma',      NULL,                    'agent.centre@allbusiness',       '+242060000102', NOW(), NOW(), @pwd, 'active'),
('U-DEMO-OPS',    'internal',   'Olivier',  'Mabiala',    NULL,                    'resp.operation@allbusiness',     '+242060000103', NOW(), NOW(), @pwd, 'active'),
('U-DEMO-KYC',    'internal',   'Koffi',    'Nkodia',     NULL,                    'agentkyc@allbusiness',           '+242060000104', NOW(), NOW(), @pwd, 'active'),
('U-DEMO-FIN',    'internal',   'Viviane',  'Loemba',     NULL,                    'resp.financier@allbusiness',     '+242060000105', NOW(), NOW(), @pwd, 'active'),
('U-DEMO-PROV',   'provider',   'Papy',     'Nzaba',      'Atelier Papy',          'prestataire@allbusiness',        '+242060000106', NOW(), NOW(), @pwd, 'active'),
('U-DEMO-CLIENT', 'individual', 'Chloé',    'Mukendi',    NULL,                    'client.particulier@allbusiness', '+242060000107', NOW(), NOW(), @pwd, 'active'),
('U-DEMO-ENTP',   'company',    'Grâce',    'Ikobo',      'BCG Services SARL',     'client.entreprise@allbusiness',  '+242060000108', NOW(), NOW(), @pwd, 'active'),
('U-DEMO-VEND',   'vendeur',    'Madingou', 'Boutique',   'Boutique Madingou',     'vendeur@allbusiness',            '+242060000109', NOW(), NOW(), @pwd, 'active'),
-- Alias EXACTS demandés le 08/11 (mêmes acteurs, identifiants de connexion exigés).
('U-DEMO-ADMIN-X',  'internal',   'Admin',    'Principal',  NULL,                    'administrateur@allbusiness',     '+242060000110', NOW(), NOW(), @pwd, 'active'),
('U-DEMO-AGC-X',    'internal',   'Daniel',   'Ngoma',      NULL,                    'agent@allbusiness',              '+242060000111', NOW(), NOW(), @pwd, 'active'),
('U-DEMO-CLIENT-X', 'individual', 'Chloé',    'Mukendi',    NULL,                    'client@allbusiness',             '+242060000112', NOW(), NOW(), @pwd, 'active');

-- Harmonisation du mot de passe de démonstration (consigne : allbusiness).
UPDATE users SET password_hash = @pwd
WHERE email IN (
  'admin@allbusiness', 'agent.centre@allbusiness', 'resp.operation@allbusiness',
  'agentkyc@allbusiness', 'resp.financier@allbusiness', 'prestataire@allbusiness',
  'client.particulier@allbusiness', 'client.entreprise@allbusiness', 'vendeur@allbusiness',
  'administrateur@allbusiness', 'agent@allbusiness', 'client@allbusiness'
);

-- Rôles : un rôle par acteur, conformément à l'organisation du 06/11.
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'admin'
WHERE u.email = 'admin@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'agent_call'
WHERE u.email = 'agent.centre@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'ops_manager'
WHERE u.email = 'resp.operation@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'agent_kyc'
WHERE u.email = 'agentkyc@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'finance_validator'
WHERE u.email = 'resp.financier@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'provider'
WHERE u.email = 'prestataire@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'client'
WHERE u.email = 'client.particulier@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'client_company'
WHERE u.email = 'client.entreprise@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'vendeur'
WHERE u.email = 'vendeur@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'admin'
WHERE u.email = 'administrateur@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'agent_call'
WHERE u.email = 'agent@allbusiness';
INSERT IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u JOIN roles r ON r.code = 'client'
WHERE u.email = 'client@allbusiness';

-- Prestataire de démonstration : profil, KYC validé (R1) et spécialités.
INSERT IGNORE INTO provider_profiles (user_id, legal_name, bio, status)
SELECT id, 'Atelier Papy — plomberie & électricité',
       'Prestataire de démonstration : dépannage électrique, plomberie et installation sanitaire à Brazzaville.',
       'active'
FROM users WHERE email = 'prestataire@allbusiness';

INSERT IGNORE INTO provider_specialties (provider_id, category_id)
SELECT p.user_id, c.id FROM provider_profiles p
JOIN users u ON u.id = p.user_id
JOIN service_categories c ON c.slug IN ('electricite', 'plomberie')
WHERE u.email = 'prestataire@allbusiness';

INSERT IGNORE INTO provider_service_areas (provider_id, area_name)
SELECT p.user_id, a.area FROM provider_profiles p
JOIN users u ON u.id = p.user_id
CROSS JOIN (SELECT 'Brazzaville — Moungali' AS area UNION SELECT 'Brazzaville — Poto-Poto' UNION SELECT 'Brazzaville — Bacongo') a
WHERE u.email = 'prestataire@allbusiness';

INSERT IGNORE INTO kyc_cases (public_id, user_id, case_type, status, current_version, decided_at, decided_by)
SELECT 'KYC-DEMO-PROV', u.id, 'provider', 'approved', 1, NOW(),
       (SELECT id FROM users WHERE email = 'agentkyc@allbusiness')
FROM users u WHERE u.email = 'prestataire@allbusiness';

-- Client entreprise : dossier KYC en attente, pour la file de l'agent KYC.
INSERT IGNORE INTO kyc_cases (public_id, user_id, case_type, status, current_version)
SELECT 'KYC-DEMO-ENTP', u.id, 'company', 'pending', 1
FROM users u WHERE u.email = 'client.entreprise@allbusiness';

-- Vendeur : demande d'accès à la fonctionnalité publicitaire (Scénario 2).
INSERT IGNORE INTO ad_access_requests (public_id, user_id, status)
SELECT 'ADA-DEMO-VEND', u.id, 'pending'
FROM users u WHERE u.email = 'vendeur@allbusiness';

-- Annonces produits RÉELLEMENT publiées par le vendeur de démonstration.
-- Prix initial + prix promotionnel facultatif ; origine du bien déclarée.
INSERT IGNORE INTO products (public_id, owner_user_id, category_id, name, description, image_url, price_fcfa, promo_price_fcfa, ownership, status)
SELECT 'P-DEMO-001', u.id, c.id, 'Baskets en cuir blanc',
       'Baskets unisexes en cuir, semelle souple et respirante. Pointures 38 à 45 disponibles en boutique.',
       '/img/produits/baskets.svg', 7500, 6000, 'shop', 'published'
FROM users u JOIN service_categories c ON c.slug = 'mode-couture'
WHERE u.email = 'vendeur@allbusiness';

INSERT IGNORE INTO products (public_id, owner_user_id, category_id, name, description, image_url, price_fcfa, promo_price_fcfa, ownership, status)
SELECT 'P-DEMO-002', u.id, c.id, 'Montre classique bracelet cuir',
       'Montre à quartz, boîtier acier, bracelet cuir véritable. Livrée dans son écrin avec garantie 12 mois.',
       '/img/produits/montre.svg', 45000, 38000, 'personal', 'published'
FROM users u JOIN service_categories c ON c.slug = 'mode-couture'
WHERE u.email = 'vendeur@allbusiness';

INSERT IGNORE INTO products (public_id, owner_user_id, category_id, name, description, image_url, price_fcfa, promo_price_fcfa, ownership, status)
SELECT 'P-DEMO-003', u.id, c.id, 'Cravate en soie bleu marine',
       'Cravate en soie, finition main, motif discret. Idéale pour les cérémonies et le bureau.',
       '/img/produits/cravate.svg', 12000, NULL, 'shop', 'published'
FROM users u JOIN service_categories c ON c.slug = 'mode-couture'
WHERE u.email = 'vendeur@allbusiness';

INSERT IGNORE INTO products (public_id, owner_user_id, category_id, name, description, image_url, price_fcfa, promo_price_fcfa, ownership, status)
SELECT 'P-DEMO-004', u.id, c.id, 'Jeu d''ustensiles de cuisine',
       'Set de 6 ustensiles en inox avec support : spatule, louche, fouet et cuillères de service.',
       '/img/produits/ustensiles.svg', 18000, 15000, 'other', 'published'
FROM users u JOIN service_categories c ON c.slug = 'alimentation-restauration'
WHERE u.email = 'vendeur@allbusiness';

INSERT IGNORE INTO products (public_id, owner_user_id, category_id, name, description, image_url, price_fcfa, promo_price_fcfa, ownership, status)
SELECT 'P-DEMO-005', u.id, c.id, 'Cuillères en inox (lot de 12)',
       'Lot de 12 cuillères en acier inoxydable, polies miroir, compatibles lave-vaisselle.',
       '/img/produits/cuilleres.svg', 5000, NULL, 'other', 'published'
FROM users u JOIN service_categories c ON c.slug = 'alimentation-restauration'
WHERE u.email = 'vendeur@allbusiness';

INSERT IGNORE INTO products (public_id, owner_user_id, category_id, name, description, image_url, price_fcfa, promo_price_fcfa, ownership, status)
SELECT 'P-DEMO-006', u.id, c.id, 'Casserole inox 24 cm',
       'Casserole en inox avec couvercle en verre, fond épais compatible tous feux. Capacité 4 litres.',
       '/img/produits/casserole.svg', 22000, 19500, 'shop', 'published'
FROM users u JOIN service_categories c ON c.slug = 'alimentation-restauration'
WHERE u.email = 'vendeur@allbusiness';

INSERT IGNORE INTO products (public_id, owner_user_id, category_id, name, description, image_url, price_fcfa, promo_price_fcfa, ownership, status)
SELECT 'P-DEMO-007', u.id, c.id, 'Voiture berline — 2019',
       'Berline essence, 62 000 km, climatisation, carnet d''entretien à jour. Carte grise et visite technique disponibles.',
       '/img/produits/voiture.svg', 4500000, 4200000, 'other', 'published'
FROM users u JOIN service_categories c ON c.slug = 'automobile-mecanique'
WHERE u.email = 'vendeur@allbusiness';

INSERT IGNORE INTO products (public_id, owner_user_id, category_id, name, description, image_url, price_fcfa, promo_price_fcfa, ownership, status)
SELECT 'P-DEMO-008', u.id, c.id, 'Sac à main en cuir',
       'Sac à main en cuir grainé, bandoulière amovible, doublure textile. Coloris camel.',
       '/img/produits/sac.svg', 25000, NULL, 'personal', 'published'
FROM users u JOIN service_categories c ON c.slug = 'mode-couture'
WHERE u.email = 'vendeur@allbusiness';
