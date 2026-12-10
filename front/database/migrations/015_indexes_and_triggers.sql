-- 015 : compteurs de références, index complémentaires et triggers d'immutabilité (§18.4, §3.2, §11.5)

-- Compteurs de numérotation continus (références internes et reçus).
CREATE TABLE IF NOT EXISTS sequence_counters (
  `name` VARCHAR(40) NOT NULL,
  `last_value` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Index complémentaires
CREATE INDEX idx_missions_client ON missions (client_user_id, status);
CREATE INDEX idx_payments_created ON payments (created_at);
CREATE INDEX idx_schedules_status ON payment_schedules (mission_id, status);

-- ---------------------------------------------------------------------------
-- Immutabilité : les écritures validées et les reçus émis ne sont ni modifiables
-- ni supprimables silencieusement (§3.2, §12.4, §11.5). Toute correction passe
-- par une écriture inverse / un annulation tracée gérée par le service finance.
-- ---------------------------------------------------------------------------
-- (Chaque déclencheur est envoyé en une seule instruction par le moteur de
--  migration : pas de directive client DELIMITER.)
CREATE TRIGGER trg_je_no_update BEFORE UPDATE ON journal_entries
FOR EACH ROW
  SIGNAL SQLSTATE '45000'
  SET MESSAGE_TEXT = 'journal_entries est en ecriture seule : creez une ecriture inverse liee';

CREATE TRIGGER trg_je_no_delete BEFORE DELETE ON journal_entries
FOR EACH ROW
  SIGNAL SQLSTATE '45000'
  SET MESSAGE_TEXT = 'journal_entries est en ecriture seule : suppression interdite';

CREATE TRIGGER trg_jl_no_update BEFORE UPDATE ON journal_lines
FOR EACH ROW
  SIGNAL SQLSTATE '45000'
  SET MESSAGE_TEXT = 'journal_lines est en ecriture seule : creez une ecriture inverse liee';

CREATE TRIGGER trg_jl_no_delete BEFORE DELETE ON journal_lines
FOR EACH ROW
  SIGNAL SQLSTATE '45000'
  SET MESSAGE_TEXT = 'journal_lines est en ecriture seule : suppression interdite';

CREATE TRIGGER trg_receipt_no_update BEFORE UPDATE ON receipts
FOR EACH ROW
  SIGNAL SQLSTATE '45000'
  SET MESSAGE_TEXT = 'receipts est en ecriture seule : utilisez l annulation ou le remplacement trace';

CREATE TRIGGER trg_receipt_no_delete BEFORE DELETE ON receipts
FOR EACH ROW
  SIGNAL SQLSTATE '45000'
  SET MESSAGE_TEXT = 'receipts est en ecriture seule : suppression interdite';

-- Les journaux d'audit sont append-only (§21.5).
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_logs
FOR EACH ROW
  SIGNAL SQLSTATE '45000'
  SET MESSAGE_TEXT = 'audit_logs est en ecriture seule';

CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_logs
FOR EACH ROW
  SIGNAL SQLSTATE '45000'
  SET MESSAGE_TEXT = 'audit_logs est en ecriture seule';
