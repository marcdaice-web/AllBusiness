-- 046 : interface du responsable des opérations.
-- 1) Circuit de validation : action « return » (retour à l'agent pour correction),
--    distincte du rejet définitif.
-- 2) Réclamations : priorité de traitement exploitable par les opérations.
-- 3) Habilitations : traitement des réclamations par le responsable des opérations.

ALTER TABLE request_workflow_steps
  MODIFY COLUMN action ENUM('transmit', 'validate', 'reject', 'return') NOT NULL;

ALTER TABLE support_tickets
  ADD COLUMN priority ENUM('low', 'normal', 'high', 'urgent') NOT NULL DEFAULT 'normal' AFTER status,
  ADD KEY idx_tickets_priority (priority);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN ('ticket.handle','ticket.create')
WHERE r.code = 'ops_manager';
