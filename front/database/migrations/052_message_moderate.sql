-- 052 : suppression d'un message par le responsable des opérations.
-- Il peut retirer un message inapproprié d'une conversation qu'il suit, en plus
-- de ses propres messages. La suppression reste définitive et tracée dans l'audit.
INSERT IGNORE INTO permissions (code, description)
VALUES ('message.moderate', 'Supprimer un message d''une conversation suivie');

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'message.moderate'
WHERE r.code IN ('ops_manager', 'admin');
