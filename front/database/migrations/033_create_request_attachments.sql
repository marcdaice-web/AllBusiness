-- 033 : pièces jointes et images des demandes de mission (Scénario 1, consigne du 06/11).
-- Les fichiers restent dans le stockage privé (stored_files) ; seul le lien est exposé,
-- et la lecture est contrôlée par les droits sur la demande.
CREATE TABLE IF NOT EXISTS request_attachments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id BIGINT UNSIGNED NOT NULL,
  file_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_request_attachment_file (file_id),
  KEY idx_request_attachments_request (request_id),
  CONSTRAINT fk_request_attachment_request FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_request_attachment_file FOREIGN KEY (file_id) REFERENCES stored_files(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
