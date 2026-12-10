-- 070 : limite stricte du nombre de nouvelles soumissions KYC après un rejet.
-- Le compteur est stocké en base (et non seulement dans l'interface) pour empêcher
-- toute contournement. 2 nouvelles soumissions maximum après le rejet initial.
ALTER TABLE kyc_cases ADD COLUMN resubmission_count INT NOT NULL DEFAULT 0;