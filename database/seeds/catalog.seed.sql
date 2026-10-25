-- Seed : secteurs et sous-secteurs (§7.1 — administrables sans modification du code)
INSERT IGNORE INTO service_categories (id, parent_id, name, slug, description) VALUES
(1, NULL, 'Bâtiment & BTP', 'batiment-btp', 'Construction, rénovation, maçonnerie, électricité, plomberie'),
(2, NULL, 'Services à domicile', 'services-a-domicile', 'Ménage, entretien, jardinage, déménagement'),
(3, NULL, 'Informatique & Digital', 'informatique-digital', 'Développement, maintenance, réseaux, graphisme'),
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
