-- 041 : la rubrique « Vérification KYC » de l'espace agent du centre d'appels
-- nécessite la consultation de la file et l'enregistrement d'une décision.
-- Seuls les rôles du centre d'appels sont concernés ; les autres acteurs gardent
-- leurs permissions existantes (agent KYC, superviseur KYC, admin).
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('kyc.view_queue', 'kyc.review')
WHERE r.code IN ('agent_call', 'supervisor_call');
