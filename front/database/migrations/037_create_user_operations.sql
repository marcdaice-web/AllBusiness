-- 037 : journal des opérations par utilisateur interne (consigne du 09/11).
-- Chaque acteur interne ne consulte QUE ses propres opérations. Le journal est
-- alimenté automatiquement par la piste d'audit (audit_logs) ; il reste distinct
-- de l'audit global, qui demeure append-only et réservé à la supervision.
CREATE TABLE IF NOT EXISTS user_operations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  action VARCHAR(80) NOT NULL,
  label VARCHAR(180) NOT NULL,
  entity_type VARCHAR(60) NULL,
  entity_id VARCHAR(60) NULL,
  details JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_user_ops_user_date (user_id, created_at),
  KEY idx_user_ops_created (created_at),
  CONSTRAINT fk_user_ops_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
