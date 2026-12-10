-- 050 : le responsable des opérations consulte les résultats KYC du dossier
-- (lecture seule). La décision KYC reste réservée aux examinateurs habilités
-- (kyc.review) : les opérations ne peuvent ni approuver ni rejeter un KYC.
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'kyc.view_queue'
WHERE r.code = 'ops_manager';
