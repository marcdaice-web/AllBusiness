-- 075 : avis clients sur les prestataires (mission réellement réalisée).
-- Un avis ne peut être publié que par le client d'une mission TERMINÉE
-- (statuts completed/closed) dont ce prestataire est l'exécutant : aucune
-- donnée fictive n'est créée par cette migration.
CREATE TABLE IF NOT EXISTS provider_reviews (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  provider_user_id BIGINT UNSIGNED NOT NULL,
  client_user_id BIGINT UNSIGNED NOT NULL,
  mission_id BIGINT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  comment TEXT NULL,
  provider_reply TEXT NULL,
  replied_at DATETIME NULL,
  status ENUM('published','hidden') NOT NULL DEFAULT 'published',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_reviews_public_id (public_id),
  UNIQUE KEY uq_provider_reviews_mission (mission_id),
  KEY idx_provider_reviews_provider (provider_user_id),
  KEY idx_provider_reviews_client (client_user_id),
  CONSTRAINT fk_provider_reviews_provider FOREIGN KEY (provider_user_id) REFERENCES users(id),
  CONSTRAINT fk_provider_reviews_client FOREIGN KEY (client_user_id) REFERENCES users(id),
  CONSTRAINT fk_provider_reviews_mission FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE,
  CONSTRAINT chk_provider_reviews_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Avis clients sur les prestataires (mission terminee verifiee)';
