-- 028 : sous-catégorie du catalogue sur les publications produits (30/10).
-- Le vendeur choisit un secteur puis une sous-catégorie ; la sous-catégorie est
-- enregistrée sur le produit lui-même (service_categories INT, premier OU second niveau).
ALTER TABLE products
  ADD COLUMN category_id INT NULL AFTER owner_user_id,
  ADD KEY idx_products_category (category_id),
  ADD CONSTRAINT fk_products_category
    FOREIGN KEY (category_id) REFERENCES service_categories(id) ON DELETE SET NULL;
