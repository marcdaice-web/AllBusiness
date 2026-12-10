-- 027 : validation des publications vendeurs par l'administrateur principal (29/10).
-- Une publication déposée part en Vérification (pending_review) : l'administrateur
-- l'approuve (published) ou la rejette (rejected, motif tracé). Le vendeur ne
-- s'auto-publie plus ; les publications déjà en ligne restent inchangées.
ALTER TABLE products
  MODIFY status ENUM('pending_review','published','rejected','draft','archived') NOT NULL DEFAULT 'pending_review';
