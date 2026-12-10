-- 004 : vérification d'identité et fichiers privés (§19.2)
-- Les documents ne sont JAMAIS servis publiquement : la table ne stocke que des métadonnées.
CREATE TABLE IF NOT EXISTS stored_files (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  owner_user_id BIGINT UNSIGNED NOT NULL,
  purpose ENUM('kyc','mission_evidence','payment_proof','receipt','other') NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  storage_path VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_stored_files_public_id (public_id),
  KEY idx_stored_files_owner (owner_user_id),
  CONSTRAINT fk_sf_owner FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kyc_cases (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  case_type ENUM('individual','company','provider') NOT NULL,
  status ENUM('pending','in_review','awaiting_documents','approved','rejected') NOT NULL DEFAULT 'pending',
  current_version INT NOT NULL DEFAULT 1,
  assigned_to BIGINT UNSIGNED NULL,
  decision_reason VARCHAR(500) NULL,
  decided_at DATETIME NULL,
  decided_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_kyc_cases_public_id (public_id),
  KEY idx_kyc_cases_user (user_id),
  KEY idx_kyc_cases_status (status),
  CONSTRAINT fk_kyc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_kyc_assigned FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_kyc_decided_by FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Chaque soumission crée une NOUVELLE version : l'ancienne n'est jamais écrasée (§6.4).
CREATE TABLE IF NOT EXISTS kyc_documents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kyc_case_id BIGINT UNSIGNED NOT NULL,
  version INT NOT NULL,
  document_type VARCHAR(60) NOT NULL,
  stored_file_id BIGINT UNSIGNED NULL,
  status ENUM('submitted','accepted','rejected','superseded') NOT NULL DEFAULT 'submitted',
  review_note VARCHAR(500) NULL,
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_kyc_docs_case (kyc_case_id, version),
  CONSTRAINT fk_kd_case FOREIGN KEY (kyc_case_id) REFERENCES kyc_cases(id) ON DELETE CASCADE,
  CONSTRAINT fk_kd_file FOREIGN KEY (stored_file_id) REFERENCES stored_files(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kyc_decisions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kyc_case_id BIGINT UNSIGNED NOT NULL,
  version INT NOT NULL,
  decision ENUM('approved','rejected','awaiting_documents','in_review') NOT NULL,
  reason VARCHAR(500) NULL,
  decided_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_kyc_decisions_case (kyc_case_id),
  CONSTRAINT fk_kdec_case FOREIGN KEY (kyc_case_id) REFERENCES kyc_cases(id) ON DELETE CASCADE,
  CONSTRAINT fk_kdec_user FOREIGN KEY (decided_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
