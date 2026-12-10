-- 071 : coordonnées de paiement du prestataire + signature du responsable financier.
-- · Le prestataire déclare SES numéros Mobile Money (MTN et/ou Airtel), distincts des
--   numéros officiels ALL BUSINESS, pour percevoir ses rémunérations.
-- · La validation financière d'un ordre de mission conserve la signature authentique
--   du responsable financier (nom, tracé, horodatage) — aucune signature préremplie.
ALTER TABLE provider_profiles
  ADD COLUMN payout_mtn_number VARCHAR(20) NULL,
  ADD COLUMN payout_airtel_number VARCHAR(20) NULL;

ALTER TABLE mission_orders
  ADD COLUMN finance_signature_image MEDIUMTEXT NULL,
  ADD COLUMN finance_signed_at DATETIME NULL;
