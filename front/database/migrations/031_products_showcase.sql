-- 031 : vitrine des produits vendeurs (consigne du 06/11).
-- · image_url : visuel de l'annonce (fichier téléversé ou image du catalogue) ;
-- · promo_price_fcfa : prix promotionnel FACULTATIF, toujours inférieur au prix initial ;
-- · ownership : origine du bien déclarée par le vendeur —
--     personal (lui appartient), shop (boutique / activité commerciale),
--     other (autre bien qu'il est autorisé à commercialiser).
ALTER TABLE products
  ADD COLUMN image_url VARCHAR(500) NULL AFTER description,
  ADD COLUMN promo_price_fcfa BIGINT UNSIGNED NULL AFTER price_fcfa,
  ADD COLUMN ownership ENUM('personal', 'shop', 'other') NOT NULL DEFAULT 'shop' AFTER category_id;
