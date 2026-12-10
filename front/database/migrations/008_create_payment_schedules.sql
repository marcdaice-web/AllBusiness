-- 008 : échéanciers de paiement (§9.8)
CREATE TABLE IF NOT EXISTS payment_schedules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mission_id BIGINT UNSIGNED NOT NULL,
  label VARCHAR(120) NOT NULL,
  kind ENUM('deposit','installment','balance') NOT NULL DEFAULT 'installment',
  amount BIGINT NOT NULL COMMENT 'Montant prévu en FCFA (entier)',
  due_date DATE NULL,
  trigger_condition ENUM('on_creation','before_start','on_completion','manual') NOT NULL DEFAULT 'manual',
  amount_paid BIGINT NOT NULL DEFAULT 0,
  status ENUM('pending','partially_paid','paid','cancelled') NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_sched_mission (mission_id),
  CONSTRAINT fk_sched_mission FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
