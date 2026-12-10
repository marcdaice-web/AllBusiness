-- 009 : paiements et événements opérateur (§19.5)
-- Référence externe UNIQUE : un même numéro de transaction ne peut être enregistré deux fois (§9.3).
CREATE TABLE IF NOT EXISTS payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  mission_id BIGINT UNSIGNED NULL,
  schedule_id BIGINT UNSIGNED NULL,
  payer_user_id BIGINT UNSIGNED NOT NULL,
  beneficiary ENUM('platform','provider') NOT NULL DEFAULT 'platform',
  beneficiary_user_id BIGINT UNSIGNED NULL,
  amount BIGINT NOT NULL COMMENT 'Montant en FCFA (entier)',
  method ENUM('mtn_momo','airtel_money','bank_transfer','cash','other') NOT NULL,
  external_reference VARCHAR(120) NULL,
  status ENUM('initiated','pending','confirmed','failed','cancelled','refunded','reconciled') NOT NULL DEFAULT 'initiated',
  confirmation_mode ENUM('automatic','manual') NULL COMMENT 'Opérations manuelles clairement distinguées (§9.6)',
  confirmed_at DATETIME NULL,
  confirmed_by BIGINT UNSIGNED NULL,
  failure_reason VARCHAR(500) NULL,
  proof_file_id BIGINT UNSIGNED NULL,
  registered_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payments_public_id (public_id),
  UNIQUE KEY uq_payments_external_ref (external_reference),
  KEY idx_payments_mission (mission_id),
  KEY idx_payments_status (status),
  KEY idx_payments_payer (payer_user_id),
  CONSTRAINT fk_pay_mission FOREIGN KEY (mission_id) REFERENCES missions(id),
  CONSTRAINT fk_pay_schedule FOREIGN KEY (schedule_id) REFERENCES payment_schedules(id) ON DELETE SET NULL,
  CONSTRAINT fk_pay_payer FOREIGN KEY (payer_user_id) REFERENCES users(id),
  CONSTRAINT fk_pay_beneficiary_user FOREIGN KEY (beneficiary_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_pay_confirmed_by FOREIGN KEY (confirmed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_pay_proof FOREIGN KEY (proof_file_id) REFERENCES stored_files(id) ON DELETE SET NULL,
  CONSTRAINT fk_pay_registered_by FOREIGN KEY (registered_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Idempotence des notifications opérateur : external_event_id UNIQUE (§9.5, §21.4).
CREATE TABLE IF NOT EXISTS payment_provider_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payment_id BIGINT UNSIGNED NULL,
  provider ENUM('mtn','airtel','manual') NOT NULL,
  external_event_id VARCHAR(120) NOT NULL,
  payload JSON NULL,
  received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at DATETIME NULL,
  result VARCHAR(120) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_event (provider, external_event_id),
  KEY idx_provider_events_payment (payment_id),
  CONSTRAINT fk_ppe_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Piste des validations (dont double validation §4.11).
CREATE TABLE IF NOT EXISTS payment_validations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payment_id BIGINT UNSIGNED NOT NULL,
  action ENUM('approve','reject') NOT NULL,
  reason VARCHAR(500) NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_pv_payment (payment_id),
  CONSTRAINT fk_pv_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE,
  CONSTRAINT fk_pv_actor FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
