-- 063 : gestion complète des produits par le vendeur (tableau de bord / Mes produits).
-- Champs réellement exploités par la fiche produit : marque facultative, stock,
-- seuil d'alerte, disponibilité, mode de livraison et galerie de photos.
-- La référence affichée est le public_id du produit (déjà unique) : aucune
-- duplication de colonne n'est nécessaire.

ALTER TABLE products
  ADD COLUMN brand VARCHAR(120) NULL AFTER name,
  ADD COLUMN stock_quantity INT NOT NULL DEFAULT 0 AFTER promo_price_fcfa,
  ADD COLUMN low_stock_threshold INT NOT NULL DEFAULT 5 AFTER stock_quantity,
  ADD COLUMN availability ENUM('in_stock', 'out_of_stock') NOT NULL DEFAULT 'in_stock' AFTER low_stock_threshold,
  ADD COLUMN delivery_mode ENUM('home', 'pickup', 'both') NULL AFTER availability,
  ADD COLUMN delivery_details VARCHAR(500) NULL AFTER delivery_mode,
  ADD COLUMN gallery JSON NULL AFTER image_url;
