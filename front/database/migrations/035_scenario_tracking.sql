-- 035 : champs nécessaires au suivi des cinq scénarios (08/11/2026).
-- · budget indicatif de la demande : obligatoire dans le parcours de commande
--   décrit par « Réajustement et amélioration » (zone → lieu → adresse → budget) ;
-- · motif et date de la décision de validation d'une publication vendeur,
--   afin que le vendeur reçoive un retour exploitable dans son espace.

ALTER TABLE service_requests
  ADD COLUMN budget_fcfa BIGINT NULL AFTER constraints_text;

ALTER TABLE products
  ADD COLUMN review_reason VARCHAR(500) NULL AFTER status,
  ADD COLUMN reviewed_at DATETIME NULL AFTER review_reason;
