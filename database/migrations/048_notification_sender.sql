-- 048 : expéditeur lisible d'une notification (affiché dans la fenêtre de lecture).
ALTER TABLE notifications
  ADD COLUMN sender_label VARCHAR(160) NULL AFTER link;
