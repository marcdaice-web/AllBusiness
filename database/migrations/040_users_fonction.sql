-- 040 : fonction de l'acteur interne, distincte du rôle applicatif.
-- Valeurs attendues : Actionnaire, Représentant, Travailleur, PDG.
ALTER TABLE users
  ADD COLUMN fonction VARCHAR(40) NULL AFTER account_type;
