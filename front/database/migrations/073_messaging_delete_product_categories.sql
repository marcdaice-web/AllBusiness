-- 073 : suppression des conversations (messagerie) et catalogue de produits dédié.
--
-- 1) Messagerie : une conversation peut être masquée pour un participant
--    (`conversation_hides`) ou retirée pour tous par la modération
--    (`conversations.deleted_at`). Aucune donnée n'est effacée : l'historique
--    reste consultable pour l'audit et les décisions.
ALTER TABLE conversations
  ADD COLUMN deleted_at DATETIME NULL,
  ADD COLUMN deleted_by BIGINT UNSIGNED NULL;

CREATE TABLE IF NOT EXISTS conversation_hides (
  conversation_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (conversation_id, user_id),
  CONSTRAINT fk_conversation_hides_conversation FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_hides_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2) Catégories de PRODUITS commercialisés (distinctes des secteurs de services
--    utilisés par les demandes, les prestataires et les missions).
CREATE TABLE IF NOT EXISTS product_categories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  parent_id INT UNSIGNED NULL,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(140) NOT NULL,
  position INT NOT NULL DEFAULT 0,
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_categories_slug (slug),
  KEY idx_product_categories_parent (parent_id),
  CONSTRAINT fk_product_categories_parent FOREIGN KEY (parent_id) REFERENCES product_categories (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO product_categories (parent_id, name, slug, position) VALUES
  (NULL, 'Électronique et informatique', 'electronique-informatique', 1),
  (NULL, 'Mode et accessoires', 'mode-accessoires', 2),
  (NULL, 'Maison et électroménager', 'maison-electromenager', 3),
  (NULL, 'Alimentation et boissons', 'alimentation-boissons', 4),
  (NULL, 'Beauté et soins', 'beaute-soins', 5),
  (NULL, 'Autres produits', 'autres-produits', 6)
ON DUPLICATE KEY UPDATE name = VALUES(name), position = VALUES(position);

-- Sous-catégories cohérentes avec chaque catégorie principale.
INSERT INTO product_categories (parent_id, name, slug, position)
SELECT p.id, v.name, v.slug, v.position
FROM (
  SELECT 'electronique-informatique' AS parent_slug, 'Téléphones et tablettes' AS name, 'telephones-tablettes' AS slug, 1 AS position
  UNION ALL SELECT 'electronique-informatique', 'Ordinateurs et accessoires', 'ordinateurs-accessoires', 2
  UNION ALL SELECT 'electronique-informatique', 'TV, audio et image', 'tv-audio-image', 3
  UNION ALL SELECT 'electronique-informatique', 'Composants et réseaux', 'composants-reseaux', 4
  UNION ALL SELECT 'electronique-informatique', 'Consoles et jeux vidéo', 'consoles-jeux-video', 5
  UNION ALL SELECT 'mode-accessoires', 'Vêtements homme', 'vetements-homme', 1
  UNION ALL SELECT 'mode-accessoires', 'Vêtements femme', 'vetements-femme', 2
  UNION ALL SELECT 'mode-accessoires', 'Chaussures', 'chaussures', 3
  UNION ALL SELECT 'mode-accessoires', 'Sacs et maroquinerie', 'sacs-maroquinerie', 4
  UNION ALL SELECT 'mode-accessoires', 'Montres et bijoux', 'montres-bijoux', 5
  UNION ALL SELECT 'mode-accessoires', 'Accessoires et lunettes', 'accessoires-lunettes', 6
  UNION ALL SELECT 'maison-electromenager', 'Électroménager', 'electromenager', 1
  UNION ALL SELECT 'maison-electromenager', 'Meubles et rangement', 'meubles-rangement', 2
  UNION ALL SELECT 'maison-electromenager', 'Cuisine et vaisselle', 'cuisine-vaisselle', 3
  UNION ALL SELECT 'maison-electromenager', 'Literie et décoration', 'literie-decoration', 4
  UNION ALL SELECT 'maison-electromenager', 'Entretien et nettoyage', 'entretien-nettoyage', 5
  UNION ALL SELECT 'alimentation-boissons', 'Produits frais', 'produits-frais', 1
  UNION ALL SELECT 'alimentation-boissons', 'Épicerie et conserves', 'epicerie-conserves', 2
  UNION ALL SELECT 'alimentation-boissons', 'Boissons et jus', 'boissons-jus', 3
  UNION ALL SELECT 'alimentation-boissons', 'Pâtisserie et snacks', 'patisserie-snacks', 4
  UNION ALL SELECT 'alimentation-boissons', 'Produits locaux', 'produits-locaux', 5
  UNION ALL SELECT 'beaute-soins', 'Soins du visage et du corps', 'soins-visage-corps', 1
  UNION ALL SELECT 'beaute-soins', 'Parfums et cosmétiques', 'parfums-cosmetiques', 2
  UNION ALL SELECT 'beaute-soins', 'Soins des cheveux', 'soins-cheveux', 3
  UNION ALL SELECT 'beaute-soins', 'Hygiène et santé', 'hygiene-sante', 4
  UNION ALL SELECT 'autres-produits', 'Fournitures et papeterie', 'fournitures-papeterie', 1
  UNION ALL SELECT 'autres-produits', 'Bricolage et outillage', 'bricolage-outillage', 2
  UNION ALL SELECT 'autres-produits', 'Articles pour bébé', 'articles-bebe', 3
  UNION ALL SELECT 'autres-produits', 'Sport et loisirs', 'sport-loisirs', 4
  UNION ALL SELECT 'autres-produits', 'Animaux et accessoires', 'animaux-accessoires', 5
) AS v
JOIN product_categories p ON p.slug = v.parent_slug
ON DUPLICATE KEY UPDATE name = VALUES(name), parent_id = VALUES(parent_id), position = VALUES(position);

-- 3) Rattachement des publications existantes : les anciennes catégories étaient
--    des secteurs de services (identifiants sans rapport avec le nouveau catalogue).
--    Chaque produit est repointé vers la catégorie produit correspondante ; à défaut,
--    « Autres produits ». Aucune ligne ne conserve une référence hors catalogue.
UPDATE products p
JOIN service_categories sc ON sc.id = p.category_id
SET p.category_id = (
  SELECT pc.id FROM product_categories pc
  WHERE pc.slug = CASE
    WHEN sc.slug LIKE 'mode%' OR sc.slug LIKE '%couture%' THEN 'mode-accessoires'
    WHEN sc.slug LIKE 'alimentation%' OR sc.slug LIKE '%restauration%' THEN 'alimentation-boissons'
    WHEN sc.slug LIKE 'informatique%' OR sc.slug LIKE '%electronique%' THEN 'electronique-informatique'
    WHEN sc.slug LIKE 'beaute%' OR sc.slug LIKE 'sante%' THEN 'beaute-soins'
    ELSE 'autres-produits'
  END
  LIMIT 1
);

UPDATE products SET category_id = (SELECT id FROM product_categories WHERE slug = 'autres-produits')
WHERE category_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM product_categories pc WHERE pc.id = category_id);
