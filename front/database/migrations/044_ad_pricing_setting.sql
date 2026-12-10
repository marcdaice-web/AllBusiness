-- 044 : grille tarifaire publicitaire centralisée (modifiable par l'administrateur).
-- Valeur JSON : [{ days, amountFcfa, label }]. Les tarifs sont immédiatement
-- visibles dans l'espace vendeur avant tout dépôt de publicité.
INSERT IGNORE INTO settings (`key`, value, value_type, description) VALUES
('ads.pricing',
 '[{"days":1,"amountFcfa":2000,"label":"Affichage 1 jour"},{"days":7,"amountFcfa":10000,"label":"Affichage 7 jours"},{"days":30,"amountFcfa":30000,"label":"Affichage 30 jours"}]',
 'json',
 'Tarifs et durées de diffusion des publicités (définis par l administrateur)');
