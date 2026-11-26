-- 026 : publications produits des vendeurs (§5.1 profil « Vendeur »).
-- Un vendeur publie ses articles (nom, description, prix en FCFA) ; tout compte
-- connecté — dont le client — consulte les publications depuis son espace.
CREATE TABLE IF NOT EXISTS products (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id VARCHAR(40) NOT NULL,
  owner_user_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(1000) NOT NULL,
  price_fcfa BIGINT UNSIGNED NOT NULL,
  status ENUM('published','draft','archived') NOT NULL DEFAULT 'published',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_products_public (public_id),
  KEY idx_products_owner (owner_user_id),
  KEY idx_products_status (status),
  CONSTRAINT fk_products_owner FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
