-- 065 : paiement client de l'ordre de mission.
-- Le client choisit 50 %, 100 % ou le solde restant, consulte le numéro
-- officiel Airtel Money d'ALL BUSINESS, transmet sa preuve, puis le
-- responsable financier vérifie la transaction et confirme le paiement.
-- Aucune passerelle externe : vérification manuelle par le responsable financier.

CREATE TABLE IF NOT EXISTS client_payment_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  mission_id BIGINT UNSIGNED NOT NULL,
  client_user_id BIGINT UNSIGNED NOT NULL,
  choice ENUM('half', 'full', 'balance') NOT NULL,
  amount BIGINT UNSIGNED NOT NULL,
  status ENUM('requested', 'proof_submitted', 'confirmed', 'rejected') NOT NULL DEFAULT 'requested',
  proof_file_id BIGINT UNSIGNED NULL,
  transaction_reference VARCHAR(120) NULL,
  note VARCHAR(500) NULL,
  rejection_reason VARCHAR(500) NULL,
  payment_id BIGINT UNSIGNED NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_client_payment_requests_public_id (public_id),
  KEY idx_cpr_mission (mission_id),
  KEY idx_cpr_client (client_user_id),
  KEY idx_cpr_status (status),
  CONSTRAINT fk_cpr_mission FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE,
  CONSTRAINT fk_cpr_client FOREIGN KEY (client_user_id) REFERENCES users(id),
  CONSTRAINT fk_cpr_proof FOREIGN KEY (proof_file_id) REFERENCES stored_files(id) ON DELETE SET NULL,
  CONSTRAINT fk_cpr_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL,
  CONSTRAINT fk_cpr_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Numéro officiel Airtel Money et instructions de paiement, gérés par le
-- responsable financier depuis son interface puis réutilisés pour chaque dossier.
INSERT IGNORE INTO settings (`key`, value, value_type, description) VALUES
('airtel_money_number', '', 'string', 'Numéro officiel Airtel Money d''ALL BUSINESS utilisé pour les paiements clients'),
('payment_instructions', 'Envoyez le montant au numéro officiel Airtel Money d''ALL BUSINESS, puis transmettez la capture de la transaction avec sa référence.', 'string', 'Instructions de paiement communiquées au client');

-- Le responsable financier confirme les paiements clients après vérification
-- manuelle de la transaction. La séparation créateur / valideur (R4) reste
-- appliquée sur les opérations internes enregistrées par un agent financier.
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'payment.confirm'
WHERE r.code = 'finance_validator';
