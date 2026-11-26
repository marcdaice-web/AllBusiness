-- 020 : fiche utilisateur enrichie pour l'ÉTAPE 1 (interfaces acteurs) :
--  · avatar_url    : photo de profil stockée dans l'espace privé (jamais public, §17.5) ;
--  · theme         : préférence d'affichage clair/sombre (§5.1 — préférences utilisateur) ;
--  · identifier     : clé exacte saisie par l'utilisateur au login/register (e-mail ou numéro).
--  · pending_email : adresse cible d'un changement d'adresse e-mail en attente de code (§5.2).
ALTER TABLE users
  ADD COLUMN identifier VARCHAR(190) NULL AFTER phone,
  ADD COLUMN avatar_url VARCHAR(255) NULL AFTER identifier,
  ADD COLUMN theme ENUM('light','dark','system') NULL AFTER avatar_url,
  ADD COLUMN pending_email VARCHAR(190) NULL AFTER theme;
