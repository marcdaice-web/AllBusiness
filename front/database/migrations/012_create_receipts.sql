-- 012 : reçus (§19.7) — référence unique et continue, émission immuable.
CREATE TABLE IF NOT EXISTS receipt_counters (
  code_prefix VARCHAR(20) NOT NULL COMMENT 'Ex. AB-PAY-2026',
  last_number INT NOT NULL DEFAULT 0,
  PRIMARY KEY (code_prefix)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS receipts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reference VARCHAR(40) NOT NULL COMMENT 'Format AB-TYPE-ANNÉE-00000 (§11.2)',
  type ENUM('VAL','OM','PAY','BNK','JRN') NOT NULL,
  status ENUM('issued','cancelled','replaced') NOT NULL DEFAULT 'issued',
  content JSON NOT NULL COMMENT 'Contenu figé au moment de l''émission',
  mission_id BIGINT UNSIGNED NULL,
  payment_id BIGINT UNSIGNED NULL,
  payout_id BIGINT UNSIGNED NULL,
  journal_entry_id BIGINT UNSIGNED NULL,
  issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  issued_by VARCHAR(60) NOT NULL DEFAULT 'system',
  cancelled_at DATETIME NULL,
  cancel_reason VARCHAR(500) NULL,
  cancelled_by BIGINT UNSIGNED NULL,
  replaced_by_receipt_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_receipts_reference (reference),
  KEY idx_receipts_mission (mission_id),
  KEY idx_receipts_payment (payment_id),
  CONSTRAINT fk_rc_mission FOREIGN KEY (mission_id) REFERENCES missions(id),
  CONSTRAINT fk_rc_payment FOREIGN KEY (payment_id) REFERENCES payments(id),
  CONSTRAINT fk_rc_payout FOREIGN KEY (payout_id) REFERENCES payouts(id),
  CONSTRAINT fk_rc_journal FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id),
  CONSTRAINT fk_rc_cancelled_by FOREIGN KEY (cancelled_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_rc_replaced_by FOREIGN KEY (replaced_by_receipt_id) REFERENCES receipts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Lien reçu annulé → reçu de remplacement (§11.5).
CREATE TABLE IF NOT EXISTS receipt_replacements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  original_receipt_id BIGINT UNSIGNED NOT NULL,
  replacement_receipt_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_receipt_original (original_receipt_id),
  CONSTRAINT fk_rr_original FOREIGN KEY (original_receipt_id) REFERENCES receipts(id),
  CONSTRAINT fk_rr_replacement FOREIGN KEY (replacement_receipt_id) REFERENCES receipts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
