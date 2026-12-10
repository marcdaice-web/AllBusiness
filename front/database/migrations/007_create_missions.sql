-- 007 : missions, ordres de mission, historique, preuves (§19.4)
CREATE TABLE IF NOT EXISTS missions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  request_id BIGINT UNSIGNED NOT NULL,
  client_user_id BIGINT UNSIGNED NOT NULL,
  provider_user_id BIGINT UNSIGNED NULL,
  category_id INT NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  location VARCHAR(200) NOT NULL,
  start_date DATE NULL,
  end_date DATE NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'XAF',
  amount BIGINT NOT NULL COMMENT 'Montant convenu en FCFA (entier)',
  deposit_amount BIGINT NOT NULL DEFAULT 0 COMMENT 'Acompte requis avant démarrage (FCFA)',
  commission_rate_bp INT NOT NULL COMMENT 'Taux figé sur la mission, points de base (500 = 5,00 %)',
  status ENUM('draft_order','order_sent','accepted','refused','deposit_pending','in_progress','on_hold','evidence_submitted','awaiting_client_confirmation','completed','closed','cancelled') NOT NULL DEFAULT 'draft_order',
  hold_reason VARCHAR(500) NULL,
  refuse_reason VARCHAR(500) NULL,
  cancel_reason VARCHAR(500) NULL,
  started_at DATETIME NULL,
  end_submitted_at DATETIME NULL,
  auto_close_at DATETIME NULL,
  client_confirmed_at DATETIME NULL,
  completed_at DATETIME NULL,
  closed_at DATETIME NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_missions_public_id (public_id),
  KEY idx_missions_request (request_id),
  KEY idx_missions_provider (provider_user_id),
  KEY idx_missions_status (status),
  CONSTRAINT fk_mis_request FOREIGN KEY (request_id) REFERENCES service_requests(id),
  CONSTRAINT fk_mis_client FOREIGN KEY (client_user_id) REFERENCES users(id),
  CONSTRAINT fk_mis_provider FOREIGN KEY (provider_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_mis_category FOREIGN KEY (category_id) REFERENCES service_categories(id) ON DELETE SET NULL,
  CONSTRAINT fk_mis_created_by FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Objet central de la plateforme (§3.1)';

-- Version envoyée aux parties conservée (§8.3)
CREATE TABLE IF NOT EXISTS mission_orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mission_id BIGINT UNSIGNED NOT NULL,
  version INT NOT NULL,
  content JSON NOT NULL,
  sent_at DATETIME NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_mission_order_version (mission_id, version),
  CONSTRAINT fk_mo_mission FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE,
  CONSTRAINT fk_mo_created_by FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mission_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mission_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(40) NULL,
  to_status VARCHAR(40) NOT NULL,
  reason VARCHAR(500) NULL,
  actor_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_msh_mission (mission_id),
  CONSTRAINT fk_msh_mission FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE,
  CONSTRAINT fk_msh_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mission_evidences (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mission_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('start_note','progress','end_proof','issue') NOT NULL,
  note VARCHAR(2000) NULL,
  stored_file_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_me_mission (mission_id),
  CONSTRAINT fk_me_mission FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE,
  CONSTRAINT fk_me_file FOREIGN KEY (stored_file_id) REFERENCES stored_files(id) ON DELETE SET NULL,
  CONSTRAINT fk_me_created_by FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
