-- 022 : variante KYC « entreprise » (§6.2 du cahier des charges).
-- Le dossier d'une société conserve ses identifiants d'entreprise : RCCM (registre
-- du commerce et du crédit mobilier) et NIU (numéro d'identification unique).
-- Colonnes NULL pour les dossiers particuliers et prestataires.
ALTER TABLE kyc_cases
  ADD COLUMN rccm VARCHAR(60) NULL,
  ADD COLUMN niu VARCHAR(60) NULL;
