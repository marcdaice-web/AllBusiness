-- 010 : commissions, reversements, remboursements (§19.5-§10)
-- Une commission par paiement confirmé : UNIQUE(payment_id, kind) → pas de double comptage.
CREATE TABLE IF NOT EXISTS commissions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payment_id BIGINT UNSIGNED NOT NULL,
  mission_id BIGINT UNSIGNED NOT NULL,
  rate_bp INT NOT NULL COMMENT 'Taux appliqué figé, points de base',
  amount BIGINT NOT NULL COMMENT 'Commission en FCFA (entier, jamais de flottant)',
  kind ENUM('charge','reversal') NOT NULL DEFAULT 'charge',
  reversed_commission_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_commission_payment_kind (payment_id, kind),
  KEY idx_commission_mission (mission_id),
  CONSTRAINT fk_com_payment FOREIGN KEY (payment_id) REFERENCES payments(id),
  CONSTRAINT fk_com_mission FOREIGN KEY (mission_id) REFERENCES missions(id),
  CONSTRAINT fk_com_reversed FOREIGN KEY (reversed_commission_id) REFERENCES commissions(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payouts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  mission_id BIGINT UNSIGNED NOT NULL,
  provider_user_id BIGINT UNSIGNED NOT NULL,
  amount BIGINT NOT NULL COMMENT 'Montant versé au prestataire (FCFA)',
  commission_amount BIGINT NOT NULL DEFAULT 0 COMMENT 'Commission retenue (FCFA)',
  method ENUM('mtn_momo','airtel_money','bank_transfer','cash','other') NOT NULL,
  external_reference VARCHAR(120) NULL,
  status ENUM('draft','pending_validation','approved','rejected','paid','failed') NOT NULL DEFAULT 'draft',
  prepared_by BIGINT UNSIGNED NOT NULL,
  validated_by BIGINT UNSIGNED NULL,
  reject_reason VARCHAR(500) NULL,
  paid_at DATETIME NULL,
  failure_reason VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payouts_public_id (public_id),
  UNIQUE KEY uq_payouts_external_ref (external_reference),
  KEY idx_payouts_mission (mission_id),
  KEY idx_payouts_status (status),
  CONSTRAINT fk_po_mission FOREIGN KEY (mission_id) REFERENCES missions(id),
  CONSTRAINT fk_po_provider FOREIGN KEY (provider_user_id) REFERENCES users(id),
  CONSTRAINT fk_po_prepared_by FOREIGN KEY (prepared_by) REFERENCES users(id),
  CONSTRAINT fk_po_validated_by FOREIGN KEY (validated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Un remboursement ne supprime JAMAIS le paiement d'origine (§10.4) : entité distincte.
CREATE TABLE IF NOT EXISTS refunds (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  payment_id BIGINT UNSIGNED NOT NULL,
  mission_id BIGINT UNSIGNED NULL COMMENT 'Mission liée (NULL si paiement hors mission)',
  amount BIGINT NOT NULL COMMENT 'Montant remboursable contrôlé (FCFA)',
  reason VARCHAR(500) NOT NULL,
  status ENUM('pending_validation','approved','rejected','processed') NOT NULL DEFAULT 'pending_validation',
  prepared_by BIGINT UNSIGNED NOT NULL,
  validated_by BIGINT UNSIGNED NULL,
  reject_reason VARCHAR(500) NULL,
  processed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_refunds_public_id (public_id),
  KEY idx_refunds_payment (payment_id),
  KEY idx_refunds_mission (mission_id),
  CONSTRAINT fk_rf_payment FOREIGN KEY (payment_id) REFERENCES payments(id),
  CONSTRAINT fk_rf_mission FOREIGN KEY (mission_id) REFERENCES missions(id),
  CONSTRAINT fk_rf_prepared_by FOREIGN KEY (prepared_by) REFERENCES users(id),
  CONSTRAINT fk_rf_validated_by FOREIGN KEY (validated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
