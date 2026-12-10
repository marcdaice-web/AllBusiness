-- 011 : finance, trésorerie et journal (§19.6)
CREATE TABLE IF NOT EXISTS financial_accounts (
  id INT NOT NULL AUTO_INCREMENT,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(120) NOT NULL,
  kind ENUM('cash','bank','mtn_momo','airtel_money') NOT NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'XAF',
  opening_balance BIGINT NOT NULL DEFAULT 0,
  opening_date DATE NOT NULL,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  PRIMARY KEY (id),
  UNIQUE KEY uq_financial_accounts_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Plan comptable MINIMAL paramétrable — à valider par le comptable désigné (§12.3).
CREATE TABLE IF NOT EXISTS chart_of_accounts (
  id INT NOT NULL AUTO_INCREMENT,
  code VARCHAR(20) NOT NULL,
  label VARCHAR(160) NOT NULL,
  kind ENUM('asset','liability','equity','income','expense') NOT NULL,
  `usage` ENUM('treasury','receivable','payable','commission','revenue','other') NOT NULL DEFAULT 'other',
  is_provisional TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_chart_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS journal_entries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  entry_ref VARCHAR(40) NOT NULL,
  entry_date DATE NOT NULL,
  description VARCHAR(255) NOT NULL,
  mission_id BIGINT UNSIGNED NULL,
  payment_id BIGINT UNSIGNED NULL,
  payout_id BIGINT UNSIGNED NULL,
  refund_id BIGINT UNSIGNED NULL,
  source_type VARCHAR(40) NOT NULL,
  source_id BIGINT UNSIGNED NULL,
  reversal_entry_id BIGINT UNSIGNED NULL COMMENT 'Lien vers écriture inverse (§12.4)',
  created_by VARCHAR(60) NOT NULL DEFAULT 'system',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_journal_entries_ref (entry_ref),
  KEY idx_je_mission (mission_id),
  KEY idx_je_payment (payment_id),
  KEY idx_je_date (entry_date),
  CONSTRAINT fk_je_mission FOREIGN KEY (mission_id) REFERENCES missions(id),
  CONSTRAINT fk_je_payment FOREIGN KEY (payment_id) REFERENCES payments(id),
  CONSTRAINT fk_je_payout FOREIGN KEY (payout_id) REFERENCES payouts(id),
  CONSTRAINT fk_je_refund FOREIGN KEY (refund_id) REFERENCES refunds(id),
  CONSTRAINT fk_je_reversal FOREIGN KEY (reversal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS journal_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  entry_id BIGINT UNSIGNED NOT NULL,
  account_id INT NOT NULL,
  side ENUM('debit','credit') NOT NULL,
  amount BIGINT NOT NULL COMMENT 'Montant entier en FCFA',
  financial_account_id INT NULL COMMENT 'Compte de trésorerie concerné le cas échéant',
  label VARCHAR(160) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_jl_entry (entry_id),
  KEY idx_jl_account (account_id),
  CONSTRAINT fk_jl_entry FOREIGN KEY (entry_id) REFERENCES journal_entries(id) ON DELETE CASCADE,
  CONSTRAINT fk_jl_account FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id),
  CONSTRAINT fk_jl_financial FOREIGN KEY (financial_account_id) REFERENCES financial_accounts(id),
  CONSTRAINT chk_jl_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS reconciliations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  financial_account_id INT NOT NULL,
  theoretical_balance BIGINT NOT NULL,
  observed_balance BIGINT NOT NULL,
  difference BIGINT NOT NULL,
  observations VARCHAR(1000) NULL,
  proof_file_id BIGINT UNSIGNED NULL,
  reconciled_by BIGINT UNSIGNED NOT NULL,
  reconciled_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_recon_account (financial_account_id),
  CONSTRAINT fk_recon_account FOREIGN KEY (financial_account_id) REFERENCES financial_accounts(id),
  CONSTRAINT fk_recon_user FOREIGN KEY (reconciled_by) REFERENCES users(id),
  CONSTRAINT fk_recon_file FOREIGN KEY (proof_file_id) REFERENCES stored_files(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
