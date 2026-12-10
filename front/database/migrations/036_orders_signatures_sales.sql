-- 036 : signatures électroniques des ordres de mission, modèle Word modifiable
-- par le responsable des opérations et suivi des ventes vendeurs avec commission.

-- Le PDF d'ordre de mission porte la signature de l'agent du centre d'appel
-- (obligatoire avant envoi) puis celle du prestataire (avant acceptation).
ALTER TABLE mission_orders
  ADD COLUMN agent_signer_name VARCHAR(160) NULL AFTER sent_at,
  ADD COLUMN agent_signed_at DATETIME NULL AFTER agent_signer_name,
  ADD COLUMN provider_signer_name VARCHAR(160) NULL AFTER agent_signed_at,
  ADD COLUMN provider_signed_at DATETIME NULL AFTER provider_signer_name;

-- Les ordres déjà envoyés (données de démonstration) reçoivent la signature de
-- leur créateur afin de rester consultables immédiatement après la migration.
UPDATE mission_orders mo
JOIN users u ON u.id = mo.created_by
SET mo.agent_signer_name = TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, ''))),
    mo.agent_signed_at = COALESCE(mo.sent_at, mo.created_at)
WHERE mo.sent_at IS NOT NULL
  AND mo.agent_signer_name IS NULL;

CREATE TABLE IF NOT EXISTS mission_order_templates (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  content JSON NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  updated_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_mot_active (is_active),
  CONSTRAINT fk_mot_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Modèle Word de l’ordre de mission ALL BUSINESS';

INSERT INTO mission_order_templates (name, content, is_active)
SELECT 'Modèle ALL BUSINESS — ordre de mission', CAST('{
  "intro": "La présente ordre de mission formalise la prestation confiée par le client au prestataire dans le cadre de la mise en relation assurée par ALL BUSINESS. Les parties s’engagent à respecter les conditions ci-dessous.",
  "paymentTerms": "Acompte à l’acceptation de l’ordre, solde après confirmation de l’exécution par le client.",
  "obligations": "Exécuter la prestation avec diligence, fournir les preuves d’exécution et signaler sans délai toute difficulté.",
  "startConditions": "La prestation démarre après confirmation de l’acompte requis et signature électronique du prestataire.",
  "closureConditions": "La mission est clôturée après confirmation du client ou à l’expiration du délai de confirmation.",
  "incidentTerms": "Tout incident est signalé dans la messagerie du dossier ; ALL BUSINESS en assure le suivi.",
  "footerNote": "Document généré par ALL BUSINESS. Toute modification ultérieure crée une nouvelle version de l’ordre de mission.",
  "agentBlockTitle": "Agent du centre d’appel ALL BUSINESS",
  "agentSignatureLabel": "Signature électronique de l’agent",
  "providerBlockTitle": "Prestataire",
  "providerSignatureLabel": "Signature électronique du prestataire"
}' AS JSON), 1
WHERE NOT EXISTS (SELECT 1 FROM mission_order_templates WHERE is_active = 1);

-- Ventes réalisées grâce à la mise en relation ALL BUSINESS. La commission est
-- figée sur la vente et ne peut jamais être inférieure à 5 %.
CREATE TABLE IF NOT EXISTS product_sales (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  product_id BIGINT UNSIGNED NULL,
  product_name VARCHAR(120) NOT NULL,
  seller_user_id BIGINT UNSIGNED NOT NULL,
  buyer_name VARCHAR(160) NOT NULL,
  buyer_phone VARCHAR(30) NULL,
  buyer_email VARCHAR(190) NULL,
  sale_amount BIGINT NOT NULL COMMENT 'Montant de la vente en FCFA',
  commission_rate_bp INT NOT NULL DEFAULT 500 COMMENT 'Commission figée (points de base, minimum 500 = 5 %)',
  commission_amount BIGINT NOT NULL COMMENT 'Commission ALL BUSINESS en FCFA',
  status ENUM('confirmed', 'cancelled') NOT NULL DEFAULT 'confirmed',
  sold_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  recorded_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_sales_public_id (public_id),
  KEY idx_product_sales_seller (seller_user_id),
  KEY idx_product_sales_product (product_id),
  KEY idx_product_sales_date (sold_at),
  CONSTRAINT fk_product_sales_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  CONSTRAINT fk_product_sales_seller FOREIGN KEY (seller_user_id) REFERENCES users(id),
  CONSTRAINT fk_product_sales_recorded_by FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_product_sales_amount CHECK (sale_amount > 0),
  CONSTRAINT chk_product_sales_commission CHECK (commission_rate_bp >= 500 AND commission_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Ventes produits et commissions ALL BUSINESS';
