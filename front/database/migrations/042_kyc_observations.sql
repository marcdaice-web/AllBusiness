-- 042 : observations internes saisies par l'examinateur KYC.
-- Elles documentent le contrôle des pièces sans changer le statut du dossier ;
-- elles restent internes (jamais exposées au titulaire) et tracées dans l'audit.
CREATE TABLE IF NOT EXISTS kyc_observations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kyc_case_id BIGINT UNSIGNED NOT NULL,
  version INT UNSIGNED NOT NULL,
  note VARCHAR(1000) NOT NULL,
  author_user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_kyc_obs_case (kyc_case_id, id),
  CONSTRAINT fk_kyc_obs_case FOREIGN KEY (kyc_case_id) REFERENCES kyc_cases(id) ON DELETE CASCADE,
  CONSTRAINT fk_kyc_obs_author FOREIGN KEY (author_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gestion intégrale du KYC par le centre d'appels : consultation de la file,
-- ouverture des pièces, demandes de compléments, validation/refus et observations.
-- Idempotent : les rôles déjà pourvus ne sont pas modifiés.
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('kyc.view_queue', 'kyc.review')
WHERE r.code IN ('agent_call', 'supervisor_call');
