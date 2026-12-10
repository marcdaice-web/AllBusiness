-- Seed : secteurs et sous-secteurs (§7.1 — administrables sans modification du code)
INSERT IGNORE INTO service_categories (id, parent_id, name, slug, description) VALUES
(1, NULL, 'Bâtiment & BTP', 'batiment-btp', 'Construction, rénovation, maçonnerie, électricité, plomberie'),
(2, NULL, 'Services à domicile', 'services-a-domicile', 'Ménage, entretien, jardinage, déménagement'),
(3, NULL, 'Informatique et digitalisation', 'informatique-digital', 'Développement, maintenance, réseaux, graphisme'),
(4, NULL, 'Transport & Logistique', 'transport-logistique', 'Livraison, transport de personnes, fret'),
(5, NULL, 'Alimentation & Restauration', 'alimentation-restauration', 'Catering, traiteur, cuisine événementielle'),
(6, NULL, 'Éducation & Formation', 'education-formation', 'Cours particuliers, formations professionnelles'),
(7, NULL, 'Santé & Bien-être', 'sante-bien-etre', 'Soins à domicile, accompagnement'),
(8, NULL, 'Beauté & Coiffure', 'beaute-coiffure', 'Coiffure, esthétique, maquillage à domicile'),
(9, 1, 'Électricité', 'electricite', 'Installation et dépannage électrique'),
(10, 1, 'Plomberie', 'plomberie', 'Installation et dépannage sanitaire'),
(11, 1, 'Maçonnerie', 'maconnerie', 'Gros œuvre et finitions'),
(12, 2, 'Ménage', 'menage', 'Nettoyage régulier ou ponctuel'),
(13, 2, 'Jardinage', 'jardinage', 'Entretien de jardins et espaces verts'),
(14, 3, 'Développement web', 'developpement-web', 'Sites et applications'),
(15, 3, 'Dépannage informatique', 'depannage-informatique', 'Matériel et logiciel'),
(16, 4, 'Livraison', 'livraison', 'Colis et courses'),
(17, 5, 'Traiteur', 'traiteur', 'Événements et réceptions');

-- 4 nouveaux secteurs pertinents pour le marché congolais (§7.1 : administrables sans code)
INSERT IGNORE INTO service_categories (id, parent_id, name, slug, description) VALUES
(18, NULL, 'Automobile & Mécanique', 'automobile-mecanique', 'Mécanique, carrosserie, pneumatique, dépannage auto et moto'),
(19, NULL, 'Agriculture & Élevage', 'agriculture-elevage', 'Maraîchage, élevage, agroforesterie, travaux agricoles'),
(20, NULL, 'Sécurité & Gardiennage', 'securite-gardiennage', 'Gardiennage, surveillance, installation d alarmes'),
(21, NULL, 'Mode & Couture', 'mode-couture', 'Couture, retouches, stylisme, fabrication textile'),
(22, 18, 'Mécanique générale', 'mecanique-generale', 'Entretien et réparation de véhicules'),
(23, 18, 'Carrosserie & peinture', 'carrosserie-peinture', 'Carrosserie, peinture, remplacement d éléments'),
(24, 19, 'Maraîchage', 'maraichage', 'Culture maraîchère et travaux de ferme'),
(25, 19, 'Élevage', 'elevage', 'Élevage de volailles, porcs et petits ruminants'),
(26, 20, 'Gardiennage', 'gardiennage', 'Surveillance de sites, véhicules et événements'),
(27, 20, 'Installation d alarmes', 'installation-alarmes', 'Alarmes, caméras et contrôle d accès'),
(28, 21, 'Couture & retouches', 'couture-retouches', 'Sur-mesure, retouches, uniformes'),
(29, 21, 'Stylisme & mode', 'stylisme-mode', 'Conseil en image, stylisme, créations');

-- Sous-catégories complètes d'« Informatique et digitalisation » (demande du 30/10 —
-- sélection MULTIPLE possible dans l'inscription prestataire) : dépannage informatique,
-- développement web, développement mobile, création de sites Internet, développement
-- d'applications, réparation d'appareils informatiques, réseaux, graphisme, assistance.
INSERT IGNORE INTO service_categories (id, parent_id, name, slug, description) VALUES
(14, 3, 'Développement web', 'developpement-web', 'Sites et applications'),
(15, 3, 'Dépannage informatique', 'depannage-informatique', 'Matériel et logiciel'),
(30, 3, 'Développement mobile', 'developpement-mobile', 'Applications Android, iOS et PWA'),
(31, 3, 'Création de sites Internet', 'creation-sites-internet', 'Sites vitrines, e-commerce, blogs et landing pages'),
(32, 3, 'Développement d''applications', 'developpement-applications', 'Logiciels métier, automatisation et intégrations'),
(33, 3, 'Réparation d''appareils informatiques', 'reparation-appareils', 'Ordinateurs, téléphones, tablettes et périphériques'),
(34, 3, 'Réseaux & Internet', 'reseaux-internet', 'Installation et configuration réseau, Wi-Fi, connexion partagée'),
(35, 3, 'Graphisme & design digital', 'graphisme-design-digital', 'Logos, affiches, identité visuelle, maquettes'),
(36, 3, 'Assistance numérique & formation', 'assistance-numerique', 'Prise en main, formations bureautiques et accompagnement numérique');
