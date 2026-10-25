-- 016 : référence unique de demande (§8.1 — "Le système attribue une référence unique à la demande")
ALTER TABLE service_requests
  ADD COLUMN reference VARCHAR(40) NULL AFTER public_id;

UPDATE service_requests SET reference = public_id WHERE reference IS NULL;

ALTER TABLE service_requests
  ADD UNIQUE KEY uq_requests_reference (reference);
