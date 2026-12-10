-- 032 : demande d'accès à la fonctionnalité publicitaire (Scénario 2, consigne du 06/11).
-- Le vendeur demande l'accès ; l'agent compétent (ad.review) accepte ou rejette avec motif.
-- Une seule demande par compte : une nouvelle demande après rejet remet le statut à pending.
CREATE TABLE IF NOT EXISTS ad_access_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  reason VARCHAR(500) NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ad_access_public (public_id),
  UNIQUE KEY uq_ad_access_user (user_id),
  KEY idx_ad_access_status (status),
  CONSTRAINT fk_ad_access_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ad_access_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
