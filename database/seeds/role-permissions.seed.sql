-- Seed : association rôles ↔ permissions (§5.3)
-- Un rôle regroupe des permissions ; les permissions restent distinctes même en cas de cumul de rôles.

-- Client particulier / entreprise / tiers : uniquement SES dossiers.
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('request.create','request.view_own','mission.view_own','payment.view_own','receipt.view_own',
 'kyc.submit','kyc.view_own','ticket.create','message.participate','catalog.view','dashboard.operational')
WHERE r.code IN ('client','client_company');

-- Client tiers : aucun droit tant que ses règles ne sont pas précisées (§4.4).

-- Prestataire : éligibilité KYC appliquée par le backend (R1).
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('catalog.view','provider.view_own','provider.manage_own','mission.view_own','mission.accept',
 'mission.decline','mission.start','mission.evidence','mission.end','payment.view_own',
 'receipt.view_own','commission.view','kyc.submit','kyc.view_own','message.participate',
 'ticket.create','dashboard.operational')
WHERE r.code = 'provider';

-- Agent du centre d'appels
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('request.view_all','request.assign','request.update','mission.view_all','message.participate',
 'ticket.create','ticket.handle','dashboard.operational','export.run','catalog.view')
WHERE r.code = 'agent_call';

-- Superviseur : contrôle qualité + escalation (pas de droits financiers)
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('request.view_all','request.assign','request.update','mission.view_all','mission.hold',
 'message.participate','ticket.handle','dashboard.operational','export.run','audit.view','catalog.view')
WHERE r.code = 'supervisor_call';

-- Agent KYC : consultations sensibles journalisées
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('kyc.view_queue','kyc.review','catalog.view','request.view_all','message.participate',
 'dashboard.operational','export.run')
WHERE r.code = 'agent_kyc';

-- Responsable des opérations : aucun droit financier par défaut (§4.9)
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('request.view_all','request.assign','request.update','mission.view_all','mission.create_order',
 'mission.send_order','mission.hold','mission.cancel','mission.close','mission.confirm',
 'provider.view_all','catalog.view','dashboard.operational','export.run','message.participate',
 'kyc.view_queue')
WHERE r.code = 'ops_manager';

-- Agent financier / caissier : enregistre, ne valide pas au-dessus du seuil
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('payment.view_all','payment.register','payment.confirm','payment.refund','payout.prepare',
 'payout.view_all','finance.accounts','finance.balances','finance.transfer','receipt.view_all',
 'commission.view','mission.view_all','dashboard.operational','dashboard.financial','export.run',
 'message.participate')
WHERE r.code = 'agent_finance';

-- Responsable financier (second valideur) : valide, ne prépare pas ses propres opérations
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('payment.view_all','payment.register','payment.validate','payment.refund','payout.validate',
 'payout.view_all','payout.prepare','finance.accounts','finance.balances','finance.journal',
 'finance.reconcile','finance.transfer','receipt.view_all','commission.view','mission.view_all',
 'dashboard.financial','export.run')
WHERE r.code = 'finance_validator';

-- Comptable : lecture, contrôle, exports — jamais de modification d'écritures
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('finance.journal','finance.balances','finance.accounts','finance.reconcile','commission.view',
 'payment.view_all','payout.view_all','receipt.view_all','mission.view_all','request.view_all',
 'dashboard.financial','export.run')
WHERE r.code = 'accountant';

-- Administrateur principal :administration générale, sans contournement des validations
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('users.manage','roles.assign','settings.manage','audit.view','catalog.admin','kyc.view_queue',
 'kyc.review','request.view_all','request.assign','mission.view_all','provider.view_all',
 'payment.view_all','payout.view_all','commission.view','receipt.view_all','receipt.cancel',
 'finance.accounts','finance.balances','finance.journal','dashboard.operational',
 'dashboard.financial','export.run','ticket.handle','message.participate','notification.manage')
WHERE r.code = 'admin';

-- Administrateur informatique : maintenance, pas de validation financière (§4.14)
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('settings.manage','audit.view','notification.manage','dashboard.operational')
WHERE r.code = 'admin_it';

-- Direction : indicateurs calculés, lecture seule
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('dashboard.operational','dashboard.financial','export.run','payment.view_all','payout.view_all',
 'commission.view','finance.balances','receipt.view_all','mission.view_all','request.view_all',
 'audit.view')
WHERE r.code = 'direction';

-- Auditeur : consultation et contrôle, aucune modification (§4.16)
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN
('audit.view','finance.journal','finance.balances','receipt.view_all','payment.view_all',
 'payout.view_all','commission.view','mission.view_all','request.view_all','kyc.view_queue',
 'export.run')
WHERE r.code = 'auditor';
