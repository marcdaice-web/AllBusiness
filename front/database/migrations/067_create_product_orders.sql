-- 067 : commandes produits/services passées directement par le client au vendeur.
-- Circuit indépendant des missions de prestation : la commande est transmise au
-- vendeur concerné, jamais au centre d'appel ni au responsable des opérations.
CREATE TABLE IF NOT EXISTS product_orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  product_id BIGINT UNSIGNED NULL,
  product_name VARCHAR(120) NOT NULL,
  seller_user_id BIGINT UNSIGNED NOT NULL,
  buyer_user_id BIGINT UNSIGNED NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  unit_price BIGINT NOT NULL DEFAULT 0,
  total_amount BIGINT NOT NULL DEFAULT 0,
  commission_rate_bp INT NOT NULL DEFAULT 500,
  commission_amount BIGINT NOT NULL DEFAULT 0,
  net_seller_amount BIGINT NOT NULL DEFAULT 0,
  buyer_phone VARCHAR(30) NULL,
  preference VARCHAR(500) NULL,
  status ENUM('received','pending','confirmed','preparing','shipped','delivered','completed','cancelled') NOT NULL DEFAULT 'received',
  status_history JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_orders_public_id (public_id),
  KEY idx_product_orders_seller (seller_user_id),
  KEY idx_product_orders_buyer (buyer_user_id),
  KEY idx_product_orders_product (product_id),
  KEY idx_product_orders_status (status),
  KEY idx_product_orders_created (created_at),
  CONSTRAINT fk_product_orders_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  CONSTRAINT fk_product_orders_seller FOREIGN KEY (seller_user_id) REFERENCES users(id),
  CONSTRAINT fk_product_orders_buyer FOREIGN KEY (buyer_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Commandes produits et services (circuit vendeur)';