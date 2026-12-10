-- 021 : la table stored_files accepte la photo de profil (étape 1, §5.1).
ALTER TABLE stored_files
  MODIFY purpose ENUM('kyc','mission_evidence','payment_proof','receipt','avatar','other') NOT NULL;
