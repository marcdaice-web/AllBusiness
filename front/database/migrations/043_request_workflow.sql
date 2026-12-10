-- 043 : circuit de validation des dossiers (agent → opérations → finance).
-- Chaque transmission est signée électroniquement (empreinte SHA-256) et
-- conservée : la validation finale reste toujours humaine.
CREATE TABLE IF NOT EXISTS request_workflow_steps (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id BIGINT UNSIGNED NOT NULL,
  stage ENUM('agent_review', 'ops_review', 'finance_review') NOT NULL,
  action ENUM('transmit', 'validate', 'reject') NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  note VARCHAR(1000) NULL,
  signature_hash CHAR(64) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_request_workflow_request (request_id),
  KEY idx_request_workflow_stage (stage),
  CONSTRAINT fk_rws_request FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_rws_actor FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
