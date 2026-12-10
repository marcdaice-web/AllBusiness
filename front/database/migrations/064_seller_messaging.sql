-- 064 : messagerie vendeur — pièces jointes, sondages, accusés de lecture,
-- suppression « pour moi » / « pour tous » et fenêtre de modification à 15 minutes.

-- Nature du message : texte, fichier/média, sondage, message vocal.
ALTER TABLE messages
  ADD COLUMN kind ENUM('text', 'file', 'poll', 'voice') NOT NULL DEFAULT 'text' AFTER is_internal,
  ADD COLUMN deleted_at DATETIME NULL AFTER edited_at,
  ADD COLUMN deleted_by BIGINT UNSIGNED NULL AFTER deleted_at,
  -- Clé fournie par l'interface pour rendre un renvoi idempotent (réessai après erreur).
  ADD COLUMN client_key VARCHAR(64) NULL AFTER deleted_by,
  ADD UNIQUE KEY uq_messages_client_key (conversation_id, client_key),
  ADD CONSTRAINT fk_messages_deleted_by FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL;

-- Dernier message lu par chaque participant : sert UNIQUEMENT aux accusés réels.
CREATE TABLE IF NOT EXISTS conversation_reads (
  conversation_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  last_read_message_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (conversation_id, user_id),
  CONSTRAINT fk_creads_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_creads_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Lecture réelle des conversations par participant';

-- Suppression « pour moi » : le message reste dans la conversation pour les autres.
CREATE TABLE IF NOT EXISTS message_hides (
  message_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (message_id, user_id),
  CONSTRAINT fk_mhides_message FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
  CONSTRAINT fk_mhides_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Messages masqués pour un seul participant';

-- Pièces jointes d'un message (image, PDF, audio) — le fichier reste dans l'espace privé.
CREATE TABLE IF NOT EXISTS message_attachments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  message_id BIGINT UNSIGNED NOT NULL,
  file_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('image', 'pdf', 'audio', 'document') NOT NULL DEFAULT 'document',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_message_attachment (message_id, file_id),
  CONSTRAINT fk_matt_message FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
  CONSTRAINT fk_matt_file FOREIGN KEY (file_id) REFERENCES stored_files(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS conversation_polls (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  message_id BIGINT UNSIGNED NOT NULL,
  question VARCHAR(300) NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_polls_public_id (public_id),
  UNIQUE KEY uq_polls_message (message_id),
  CONSTRAINT fk_poll_message FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
  CONSTRAINT fk_poll_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS conversation_poll_options (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  poll_id BIGINT UNSIGNED NOT NULL,
  label VARCHAR(160) NOT NULL,
  position INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_poll_options_poll (poll_id),
  CONSTRAINT fk_poll_option_poll FOREIGN KEY (poll_id) REFERENCES conversation_polls(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Un participant vote pour une seule proposition, et peut changer son vote.
CREATE TABLE IF NOT EXISTS conversation_poll_votes (
  poll_id BIGINT UNSIGNED NOT NULL,
  option_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (poll_id, user_id),
  KEY idx_poll_votes_option (option_id),
  CONSTRAINT fk_poll_vote_poll FOREIGN KEY (poll_id) REFERENCES conversation_polls(id) ON DELETE CASCADE,
  CONSTRAINT fk_poll_vote_option FOREIGN KEY (option_id) REFERENCES conversation_poll_options(id) ON DELETE CASCADE,
  CONSTRAINT fk_poll_vote_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- La fenêtre de modification est portée à 15 minutes par la consigne fonctionnelle.
-- La vérification reste faite en base (NOW() - INTERVAL 15 MINUTE).
