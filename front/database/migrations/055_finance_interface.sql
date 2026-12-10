-- 055 : interface du responsable financier.
-- 1) Le barème des commissions porte désormais la catégorie et le statut, pour
--    suivre l'arborescence secteur → catégorie → sous-catégorie.
-- 2) L'étape financière peut être marquée « en cours d'examen » sans faire
--    avancer le circuit.
-- 3) Un reversement conserve la date à laquelle son examen a commencé.
ALTER TABLE commission_rates
  ADD COLUMN category VARCHAR(120) NULL AFTER sector,
  ADD COLUMN status ENUM('active', 'inactive') NOT NULL DEFAULT 'active' AFTER notes;

ALTER TABLE request_workflow_steps
  MODIFY COLUMN action ENUM('transmit', 'validate', 'reject', 'return', 'examine') NOT NULL;

ALTER TABLE payouts
  ADD COLUMN examined_at DATETIME NULL AFTER paid_at;
