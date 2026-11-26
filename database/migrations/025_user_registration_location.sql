-- 025 : localisation et détails d'inscription (cahier des charges §5.1 — « adresse et ville obligatoires »).
-- L'adresse, la ville et la zone sont renseignées à l'inscription (étape 1 du formulaire) et
-- restent modifiables ensuite depuis la fiche profil. profile_details regroupe les informations
-- propres au profil (entreprise, prestataire, vendeur) sans multiplier les colonnes.
ALTER TABLE users
  ADD COLUMN address VARCHAR(255) NULL AFTER business_name,
  ADD COLUMN city VARCHAR(80) NULL AFTER address,
  ADD COLUMN zone VARCHAR(120) NULL AFTER city,
  ADD COLUMN profile_details JSON NULL AFTER zone;
