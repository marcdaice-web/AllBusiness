-- 053 : barème officiel des commissions (secteur / sous-catégorie).
-- La structure est prête à accueillir le barème transmis ultérieurement ;
-- aucun taux n'est inventé ici, la table reste vide tant que l'affiche officielle
-- n'a pas été saisie.
CREATE TABLE IF NOT EXISTS commission_rates (
  id INT NOT NULL AUTO_INCREMENT,
  sector VARCHAR(120) NOT NULL,
  subcategory VARCHAR(120) NULL,
  rate_pct DECIMAL(6,3) NOT NULL,
  min_amount BIGINT NULL,
  max_amount BIGINT NULL,
  notes VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_commission_rates_sector (sector)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
