-- 072 : identifiant propre du profil prestataire.
-- Les tables provider_specialties et provider_service_areas doivent référencer
-- provider_profiles(id), pas users(id). La base de développement avait déjà été
-- migrée manuellement ; cette migration rend le schéma officiel idempotent et
-- aligne les bases de test créées depuis les migrations.
DELIMITER //
CREATE PROCEDURE ab_072_provider_profile_id()
BEGIN
  DECLARE has_id INT DEFAULT 0;
  DECLARE fk_spec VARCHAR(64) DEFAULT NULL;
  DECLARE fk_area VARCHAR(64) DEFAULT NULL;

  SELECT COUNT(*) INTO has_id
    FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'provider_profiles'
     AND COLUMN_NAME = 'id';

  IF has_id = 0 THEN
    SELECT CONSTRAINT_NAME INTO fk_spec
      FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'provider_specialties'
       AND REFERENCED_TABLE_NAME = 'provider_profiles'
     LIMIT 1;

    IF fk_spec IS NOT NULL THEN
      SET @sql = CONCAT('ALTER TABLE provider_specialties DROP FOREIGN KEY `', fk_spec, '`');
      PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
    END IF;

    SELECT CONSTRAINT_NAME INTO fk_area
      FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'provider_service_areas'
       AND REFERENCED_TABLE_NAME = 'provider_profiles'
     LIMIT 1;

    IF fk_area IS NOT NULL THEN
      SET @sql = CONCAT('ALTER TABLE provider_service_areas DROP FOREIGN KEY `', fk_area, '`');
      PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
    END IF;

    ALTER TABLE provider_profiles
      ADD COLUMN id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT FIRST,
      DROP PRIMARY KEY,
      ADD PRIMARY KEY (id),
      ADD UNIQUE KEY uq_provider_user (user_id);

    -- Les anciennes lignes utilisaient user_id comme identifiant de profil.
    UPDATE provider_specialties ps
      JOIN provider_profiles p ON p.user_id = ps.provider_id
       SET ps.provider_id = p.id;

    UPDATE provider_service_areas psa
      JOIN provider_profiles p ON p.user_id = psa.provider_id
       SET psa.provider_id = p.id;

    ALTER TABLE provider_specialties
      ADD CONSTRAINT fk_provider_specialty_profile
      FOREIGN KEY (provider_id) REFERENCES provider_profiles(id) ON DELETE CASCADE;

    ALTER TABLE provider_service_areas
      ADD CONSTRAINT fk_provider_area_profile
      FOREIGN KEY (provider_id) REFERENCES provider_profiles(id) ON DELETE CASCADE;
  END IF;
END//
DELIMITER ;

CALL ab_072_provider_profile_id();
DROP PROCEDURE ab_072_provider_profile_id;
