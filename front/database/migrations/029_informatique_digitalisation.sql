-- 029 : secteur « Informatique et digitalisation » (demande du 30/10 — intitulé EXACT)
-- Le secteur racine n° 3 était « Informatique & Digital » ; il devient
-- « Informatique et digitalisation » et reçoit des sous-catégories PERTINENTES,
-- SÉLECTIONNABLES EN PLUSIEURS par le prestataire (dépannage, développement web,
-- développement mobile, création de sites, applications, réparation…).
UPDATE service_categories
SET name = 'Informatique et digitalisation'
WHERE id = 3;

INSERT IGNORE INTO service_categories (id, parent_id, name, slug, description) VALUES
(30, 3, 'Développement mobile', 'developpement-mobile', 'Applications Android, iOS et PWA'),
(31, 3, 'Création de sites Internet', 'creation-sites-internet', 'Sites vitrines, e-commerce, blogs et landing pages'),
(32, 3, 'Développement d''applications', 'developpement-applications', 'Logiciels métier, automatisation et intégrations'),
(33, 3, 'Réparation d''appareils informatiques', 'reparation-appareils', 'Ordinateurs, téléphones, tablettes et périphériques'),
(34, 3, 'Réseaux & Internet', 'reseaux-internet', 'Installation et configuration réseau, Wi-Fi, connexion partagée'),
(35, 3, 'Graphisme & design digital', 'graphisme-design-digital', 'Logos, affiches, identité visuelle, maquettes'),
(36, 3, 'Assistance numérique & formation', 'assistance-numerique', 'Prise en main, formations bureautiques et accompagnement numérique');
