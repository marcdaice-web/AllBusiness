-- 018 : dépôts, retraits et transferts de trésorerie (§12.6)
-- Préparateur et vérificateur distincts quand la double validation s'applique.
CREATE TABLE IF NOT EXISTS finance_transfers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  prepared_by BIGINT UNSIGNED NOT NULL,
  validated_by BIGINT UNSIGNED NULL,
  from_account_code VARCHAR(30) NULL,
  to_account_code VARCHAR(30) NULL,
  amount BIGINT NOT NULL COMMENT 'Montant entier en FCFA',
  motif VARCHAR(500) NOT NULL,
  proof_file_id BIGINT UNSIGNED NULL,
  status ENUM('pending_validation','approved','rejected','executed') NOT NULL DEFAULT 'pending_validation',
  needs_validation TINYINT(1) NOT NULL DEFAULT 0,
  reject_reason VARCHAR(500) NULL,
  entry_id BIGINT UNSIGNED NULL,
  executed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_finance_transfers_public_id (public_id),
  KEY idx_ft_status (status),
  CONSTRAINT fk_ft_prepared_by FOREIGN KEY (prepared_by) REFERENCES users(id),
  CONSTRAINT fk_ft_validated_by FOREIGN KEY (validated_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_ft_proof FOREIGN KEY (proof_file_id) REFERENCES stored_files(id) ON DELETE SET NULL,
  CONSTRAINT fk_ft_entry FOREIGN KEY (entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Compte « opérations externes » du plan comptable provisoire (§12.3 — à valider).
INSERT IGNORE INTO chart_of_accounts (code, label, kind, `usage`, is_provisional) VALUES
('1090', 'Opérations externes de trésorerie', 'asset', 'other', 1);
