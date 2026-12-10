-- 058 : espace administrateur principal — sanctions, KYC interne, corbeille,
-- mot de passe provisoire et durées publicitaires demandées.

-- Mot de passe provisoire : doit être changé à la première connexion.
ALTER TABLE users
  ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0 AFTER status;

-- ---------------------------------------------------------------------------
-- Sanctions des comptes (badges : en attente / actives / définitives / levées)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sanctions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  target_user_id BIGINT UNSIGNED NOT NULL,
  sanction_type ENUM('warning','suspension','permanent') NOT NULL DEFAULT 'warning',
  status ENUM('pending','active','permanent','lifted') NOT NULL DEFAULT 'active',
  reason TEXT NOT NULL,
  decision_reason VARCHAR(500) NULL,
  suspended_session_revoked TINYINT(1) NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED NULL,
  decided_by BIGINT UNSIGNED NULL,
  decided_at DATETIME NULL,
  lifted_by BIGINT UNSIGNED NULL,
  lifted_at DATETIME NULL,
  lift_reason VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sanctions_public_id (public_id),
  KEY idx_sanctions_target (target_user_id),
  KEY idx_sanctions_status (status),
  CONSTRAINT fk_sanctions_target FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_sanctions_created FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_sanctions_decided FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_sanctions_lifted FOREIGN KEY (lifted_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Vérification KYC des comptes internes (opérations, centre d'appel, finance)
-- Un dossier est créé à la première consultation pour chaque couple
-- utilisateur / rôle concerné.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS internal_kyc_reviews (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  role_code VARCHAR(40) NOT NULL,
  status ENUM('pending','in_review','awaiting_documents','approved','rejected') NOT NULL DEFAULT 'pending',
  decision_reason VARCHAR(500) NULL,
  decided_by BIGINT UNSIGNED NULL,
  decided_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_internal_kyc_user_role (user_id, role_code),
  KEY idx_internal_kyc_status (status),
  CONSTRAINT fk_internal_kyc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_internal_kyc_decided FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Corbeille administrateur : conservation 30 jours des éléments supprimés par
-- les agents, avec auteur, date et restauration possible.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trash_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id VARCHAR(120) NOT NULL,
  label VARCHAR(255) NOT NULL,
  table_name VARCHAR(120) NOT NULL,
  payload JSON NOT NULL,
  deleted_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  purge_after DATETIME NOT NULL,
  restored_at DATETIME NULL,
  restored_by BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_trash_public_id (public_id),
  KEY idx_trash_deleted (deleted_at),
  CONSTRAINT fk_trash_deleted_by FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_trash_restored_by FOREIGN KEY (restored_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Durées publicitaires : 1 jour, 1 semaine, 2 semaines, 1 mois.
-- La mise à jour ne s'applique qu'à la grille par défaut d'origine afin de ne
-- jamais écraser une grille personnalisée par l'administrateur.
-- ---------------------------------------------------------------------------
UPDATE settings
SET value = '[{"days":1,"amountFcfa":2000,"label":"1 jour"},{"days":7,"amountFcfa":10000,"label":"1 semaine"},{"days":14,"amountFcfa":18000,"label":"2 semaines"},{"days":30,"amountFcfa":30000,"label":"1 mois"}]'
WHERE `key` = 'ads.pricing'
  AND value LIKE '%"days":30%'
  AND value NOT LIKE '%"days":14%';
