-- 062 : la table stored_files accepte le logo de l'entreprise (paramètres admin).
ALTER TABLE stored_files
  MODIFY purpose ENUM('kyc','mission_evidence','payment_proof','receipt','avatar','company_logo','other') NOT NULL;