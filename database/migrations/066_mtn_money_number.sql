-- 066 : deux numéros officiels de paiement distincts (MTN Money et Airtel Money).
-- Les deux numéros sont gérés par le responsable financier et repris dans les
-- instructions client et le PDF de l'ordre de mission.
INSERT IGNORE INTO settings (`key`, value, value_type, description) VALUES
('mtn_money_number', '', 'string', 'Numéro officiel MTN Money d''ALL BUSINESS utilisé pour les paiements clients');

-- Le texte par défaut mentionnait uniquement Airtel Money : il est mis à jour
-- seulement s'il n'a jamais été personnalisé par le responsable financier.
UPDATE settings
SET value = 'Envoyez le montant à l''un des numéros officiels ALL BUSINESS (MTN Money ou Airtel Money), puis transmettez la preuve de paiement avec sa référence.'
WHERE `key` = 'payment_instructions'
  AND value LIKE 'Envoyez le montant au numéro officiel Airtel Money%';
