-- 045 : corrections de l'interface agent du centre d'appels.
-- 1) Corbeille de l'historique : suppression réversible (deleted_at).
-- 2) Circuit de validation : signature nominative ET signature dessinée (image).
-- 3) Justificatifs du profil (pièce d'identité, justificatif de domicile).

ALTER TABLE user_operations
  ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL AFTER created_at,
  ADD KEY idx_user_operations_deleted (user_id, deleted_at);

ALTER TABLE request_workflow_steps
  ADD COLUMN signature_name VARCHAR(120) NULL AFTER note,
  ADD COLUMN signature_image MEDIUMTEXT NULL AFTER signature_name;

CREATE TABLE IF NOT EXISTS user_documents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  document_type ENUM('identity_document', 'proof_of_address') NOT NULL,
  file_id BIGINT UNSIGNED NULL,
  original_name VARCHAR(255) NOT NULL,
  status ENUM('pending', 'validated', 'rejected') NOT NULL DEFAULT 'pending',
  reason VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_documents_public_id (public_id),
  KEY idx_user_documents_user (user_id, document_type),
  CONSTRAINT fk_ud_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ud_file FOREIGN KEY (file_id) REFERENCES stored_files(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
