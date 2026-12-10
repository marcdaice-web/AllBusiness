-- 024 : acteur VENDEUR (vignette « Vendeur » de la page de présentation — améliorations 28/10).
--  · account_type : nouveau type de compte « vendeur » (vente de produits sur la plateforme) ;
--  · rôle associé `vendeur` ajouté par database/seeds/roles.seed.sql (INSERT IGNORE, seed rejouable).
-- Le reste du parcours vendeur (permissions, pages dédiées) sera câblé à l'étape 5 du plan.
ALTER TABLE users
  MODIFY account_type ENUM('individual','company','third_party','provider','internal','vendeur')
  NOT NULL DEFAULT 'individual';
