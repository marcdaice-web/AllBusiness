-- 049 : circuit complet de signature des ordres de mission.
-- Agent (signature du dossier) → opérations (vérification + signature finale)
-- → responsable financier (validation). Chaque étape est horodatée et
-- nominative ; le PDF conserve toutes les signatures déjà apposées.

ALTER TABLE mission_orders
  ADD COLUMN ops_verified_at DATETIME NULL AFTER provider_signed_at,
  ADD COLUMN ops_signer_name VARCHAR(160) NULL AFTER ops_verified_at,
  ADD COLUMN ops_signed_at DATETIME NULL AFTER ops_signer_name,
  ADD COLUMN returned_for_correction_at DATETIME NULL AFTER ops_signed_at,
  ADD COLUMN correction_reason VARCHAR(500) NULL AFTER returned_for_correction_at,
  ADD COLUMN finance_submitted_at DATETIME NULL AFTER correction_reason,
  ADD COLUMN finance_validator_name VARCHAR(160) NULL AFTER finance_submitted_at,
  ADD COLUMN finance_validated_at DATETIME NULL AFTER finance_validator_name,
  ADD COLUMN finance_decision ENUM('approved', 'rejected') NULL AFTER finance_validated_at,
  ADD COLUMN finance_reason VARCHAR(500) NULL AFTER finance_decision;
