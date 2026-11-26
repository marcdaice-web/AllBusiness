-- 038 : modification d'un message pendant les 5 minutes suivant son envoi.
-- `edited_at` conserve la trace de la dernière modification (null = jamais modifié).
ALTER TABLE messages
  ADD COLUMN edited_at DATETIME NULL AFTER created_at;
