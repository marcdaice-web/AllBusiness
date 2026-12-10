-- 076 : profil public du prestataire + réalisations (jusqu'à 8 photos).
ALTER TABLE provider_profiles
  ADD COLUMN is_visible TINYINT(1) NOT NULL DEFAULT 1 AFTER status;

ALTER TABLE stored_files
  MODIFY purpose ENUM('kyc','mission_evidence','payment_proof','receipt','avatar','company_logo','provider_realization','other') NOT NULL;

CREATE TABLE IF NOT EXISTS provider_realizations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider_profile_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  description VARCHAR(500) NULL,
  photo_file_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_provider_realizations_profile (provider_profile_id),
  CONSTRAINT fk_provider_realizations_profile FOREIGN KEY (provider_profile_id) REFERENCES provider_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_provider_realizations_file FOREIGN KEY (photo_file_id) REFERENCES stored_files(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;