-- 059 : espace administrateur — précisions du dossier de sanction.
-- Un avertissement ou une sanction conserve désormais le message adressé à
-- l'utilisateur, les conditions prononcées, la durée et la délégation au
-- responsable des opérations.

ALTER TABLE sanctions
  ADD COLUMN contact_message TEXT NULL AFTER reason,
  ADD COLUMN conditions_text TEXT NULL AFTER contact_message,
  ADD COLUMN duration_days INT NULL AFTER conditions_text,
  ADD COLUMN ends_at DATETIME NULL AFTER duration_days,
  ADD COLUMN forwarded_to VARCHAR(40) NULL AFTER ends_at,
  ADD COLUMN forwarded_at DATETIME NULL AFTER forwarded_to;
