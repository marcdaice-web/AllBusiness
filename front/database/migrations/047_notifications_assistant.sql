-- 047 : notifications complètes et décisions de l'assistance IA.
-- 1) Une notification peut pointer vers la conversation concernée (réponse
--    directe depuis le panneau) et vers une page métier (lien).
-- 2) Le corps d'une notification n'est plus tronqué (message intégral).
-- 3) Justificatifs d'identité : recto et verso distincts.
-- 4) Décisions humaines de l'assistance IA réellement conservées.

ALTER TABLE notifications
  ADD COLUMN conversation_id BIGINT UNSIGNED NULL AFTER body,
  ADD COLUMN link VARCHAR(255) NULL AFTER conversation_id,
  MODIFY COLUMN body TEXT NOT NULL,
  ADD KEY idx_notif_conversation (conversation_id),
  ADD CONSTRAINT fk_notif_conversation FOREIGN KEY (conversation_id)
    REFERENCES conversations(id) ON DELETE SET NULL;

ALTER TABLE user_documents
  MODIFY COLUMN document_type ENUM(
    'identity_document',
    'identity_document_recto',
    'identity_document_verso',
    'proof_of_address'
  ) NOT NULL;

CREATE TABLE IF NOT EXISTS assistant_decisions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id BIGINT UNSIGNED NOT NULL,
  action ENUM('accept', 'reject', 'modify', 'redo', 'cancel') NOT NULL,
  note TEXT NULL,
  applied_suggestions TEXT NULL,
  decided_by BIGINT UNSIGNED NOT NULL,
  decided_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_assistant_decisions_request (request_id, id),
  CONSTRAINT fk_ad_request FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_ad_user FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
