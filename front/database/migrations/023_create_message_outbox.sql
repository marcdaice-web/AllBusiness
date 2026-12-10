-- 023 : messagerie SentDM (SMS / WhatsApp / RCS) — §14 Notifications.
-- Boîte d'envoi : chaque message émis est tracé avec son identifiant fournisseur
-- et son statut de livraison (mis à jour par le webhook signé ou par sondage API).
CREATE TABLE IF NOT EXISTS message_outbox (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  sender_user_id BIGINT UNSIGNED NULL,
  target_user_id BIGINT UNSIGNED NULL,
  channel ENUM('auto','sms','whatsapp','rcs') NOT NULL DEFAULT 'auto',
  to_phone VARCHAR(32) NOT NULL,
  template_id VARCHAR(120) NULL,
  template_name VARCHAR(120) NULL,
  parameters JSON NULL,
  provider VARCHAR(20) NOT NULL DEFAULT 'sentdm',
  provider_message_id VARCHAR(120) NULL,
  status ENUM('logged','queued','sent','delivered','read','failed','blocked','filtered') NOT NULL DEFAULT 'logged',
  error_code VARCHAR(40) NULL,
  error_message VARCHAR(500) NULL,
  sandbox TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  delivered_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_message_outbox_public (public_id),
  KEY idx_message_outbox_status (status),
  KEY idx_message_outbox_provider_id (provider_message_id),
  KEY idx_message_outbox_created (created_at),
  CONSTRAINT fk_msg_outbox_sender FOREIGN KEY (sender_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_msg_outbox_target FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Désabonnement (conformité) : « STOP » / « ARRET » reçu sur un canal interdit
-- tout nouvel envoi non sollicité à ce numéro (§14, respect du consentement).
CREATE TABLE IF NOT EXISTS message_opt_outs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  phone VARCHAR(32) NOT NULL,
  channel ENUM('sms','whatsapp','rcs','all') NOT NULL DEFAULT 'all',
  reason VARCHAR(120) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_message_opt_out (phone, channel),
  KEY idx_message_opt_out_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
