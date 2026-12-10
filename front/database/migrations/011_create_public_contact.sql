-- 011 : messages du formulaire « Contactez-nous » (visiteur public)
-- Chaque message est conservé et tracé : le statut distingue reçu / envoyé / échoué.
CREATE TABLE IF NOT EXISTS public_contact_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL,
  subject VARCHAR(160) NOT NULL,
  need VARCHAR(500) NULL,
  message TEXT NOT NULL,
  destination_email VARCHAR(190) NOT NULL,
  status ENUM('received', 'sent', 'failed') NOT NULL DEFAULT 'received',
  sent_at DATETIME NULL,
  error VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_pcm_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
