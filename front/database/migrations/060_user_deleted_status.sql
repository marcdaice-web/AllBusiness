-- Ajout du statut « deleted » pour la suppression définitive des comptes internes.
ALTER TABLE users
  MODIFY COLUMN status ENUM('active','suspended','pending_verification','deleted') NOT NULL DEFAULT 'pending_verification';