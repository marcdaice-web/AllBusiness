-- Seed : rôles (§4 du cahier des charges — revu le 03/11)
-- Purge idempotente des rôles supprimés sur instruction (bases déjà initialisées) :
-- visiteur public, comptable, administrateur informatique (fusionné dans l'admin),
-- direction, auditeur autorisé.
-- RÉTABLIS le 03/11 (décision utilisateur) : responsable des opérations (§4.9) et
-- responsable financier / second valideur (§4.11) — la chaîne de gestion des missions
-- repasse d'un acteur au suivant, et la double validation (R4) retrouve un second
-- valideur distinct du créateur.
DELETE FROM ur USING user_roles ur JOIN roles r ON r.id = ur.role_id
WHERE r.code IN ('public_visitor','accountant','admin_it','direction','auditor');
DELETE rp FROM role_permissions rp JOIN roles r ON r.id = rp.role_id
WHERE r.code IN ('public_visitor','accountant','admin_it','direction','auditor');
DELETE FROM roles
WHERE code IN ('public_visitor','accountant','admin_it','direction','auditor');
INSERT IGNORE INTO roles (code, label, description, is_internal) VALUES
('client', 'Client particulier', 'Demande des services, suit ses missions et règle les sommes prévues', 0),
('client_company', 'Client entreprise', 'Demande des services pour le compte d une organisation', 0),
('client_tier', 'Client tiers', 'Profil tiers — inactif tant que ses règles ne sont pas précisées (§4.4)', 0),
('provider', 'Prestataire', 'Présente ses compétences, reçoit et exécute les missions', 0),
('vendeur', 'Vendeur', 'Propose et vend ses produits sur la plateforme', 0),
('agent_call', 'Agent du centre d appels', 'Enregistre, oriente et suit les demandes (§4.6)', 1),
('supervisor_call', 'Superviseur du centre d appels', 'Contrôle la qualité et le traitement des demandes', 1),
('agent_kyc', 'Agent KYC', 'Vérifie identité et documents', 1),
('agent_finance', 'Agent financier / caissier', 'Enregistre les opérations financières', 1),
('ops_manager', 'Responsable des opérations', 'Pilote le traitement des demandes et des missions : affectation, ordre de mission, suivi (§4.9)', 1),
('finance_validator', 'Responsable financier / second valideur', 'Contrôle et valide les opérations sensibles au-delà du seuil — jamais créateur de l opération (§4.11, R4)', 1),
('admin', 'Administrateur principal', 'Comptes internes, rôles, paramètres, exploitation informatique et validations financières', 1);
