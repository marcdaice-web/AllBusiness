-- 056 : signature manuscrite (tracé) des ordres de mission + informations
-- professionnelles complémentaires du prestataire.
--
-- Le nom du signataire et l'horodatage existaient déjà (migration 036) ; on
-- conserve désormais également le TRACÉ de la signature (PNG en data URL) pour
-- que le document signé transmis au responsable des opérations soit consultable.
-- Les documents restent versionnés : une nouvelle version de l'ordre exige de
-- nouvelles signatures (les colonnes sont propres à chaque version).

ALTER TABLE mission_orders
  ADD COLUMN provider_signature_image LONGTEXT NULL AFTER provider_signed_at,
  ADD COLUMN ops_signature_image LONGTEXT NULL AFTER ops_signed_at;

-- Les informations professionnelles complémentaires (qualifications, formations,
-- expériences, disponibilité…) sont stockées dans users.profile_details sous la
-- clé « professional ». Aucune table supplémentaire n'est nécessaire : le JSON
-- est déjà lu par l'annuaire et par le responsable des opérations.
