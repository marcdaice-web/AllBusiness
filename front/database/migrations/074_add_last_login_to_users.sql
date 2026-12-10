-- 074 : last_login for inactivity detection
ALTER TABLE users ADD COLUMN last_login DATETIME NULL DEFAULT NULL COMMENT 'Dernière connexion de l''utilisateur';