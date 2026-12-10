-- 030 : module PUBLICITÉ / « Espace promotion » (document « Réajustement et amélioration »).
-- Une entreprise (ou un compte autorisé) dépose une publicité → montant présenté →
-- paiement Mobile Money (SIMULATION de démonstration) → reçu émis → validation par
-- l'administrateur principal → publication automatique avec date de fin → expiration
-- automatique + statistiques d'affichage.
CREATE TABLE IF NOT EXISTS ads (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(30) NOT NULL,
  reference VARCHAR(40) NOT NULL COMMENT 'Format PUB-2026-00001',
  owner_user_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  ad_type ENUM('banner','featured','targeted') NOT NULL DEFAULT 'banner'
    COMMENT 'bannière simple / mise en avant / ciblée par secteur',
  target_sector VARCHAR(120) NULL COMMENT 'Secteur visé si pub ciblée',
  duration_days INT NOT NULL COMMENT '1, 7 ou 30 jours',
  amount_fcfa INT NOT NULL COMMENT 'Tarif : 1 j = 2 000 / 7 j = 10 000 / 30 j = 30 000 FCFA',
  status ENUM('pending_payment','awaiting_review','published','rejected','expired')
    NOT NULL DEFAULT 'pending_payment',
  reject_reason VARCHAR(500) NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  paid_at DATETIME NULL,
  payment_method VARCHAR(40) NULL,
  payment_reference VARCHAR(80) NULL COMMENT 'SIMUL-* : démonstration, jamais une transaction réelle',
  receipt_id BIGINT UNSIGNED NULL,
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  impressions INT NOT NULL DEFAULT 0,
  clicks INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ads_public_id (public_id),
  UNIQUE KEY uq_ads_reference (reference),
  KEY idx_ads_owner (owner_user_id),
  KEY idx_ads_status (status),
  KEY idx_ads_ends (ends_at),
  CONSTRAINT fk_ads_owner FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ads_receipt FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE SET NULL,
  CONSTRAINT fk_ads_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
