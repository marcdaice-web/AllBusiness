-- 057 : justificatif joint à un incident / une réclamation.
-- Le fichier est stocké dans le stockage privé (stored_files) et rattaché au
-- ticket. L'accès reste contrôlé par l'API (propriétaire du ticket et agents).

ALTER TABLE support_tickets
  ADD COLUMN attachment_file_id BIGINT UNSIGNED NULL AFTER description,
  ADD CONSTRAINT fk_st_attachment FOREIGN KEY (attachment_file_id)
    REFERENCES stored_files(id) ON DELETE SET NULL;
