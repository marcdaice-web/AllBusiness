-- Seed : paramètres centralisés (§16, §3.7) — toute valeur modifiable est journalisée.
-- Aucun secret ici (les clés opérateur vivent dans les variables d environnement, §9.7).
INSERT IGNORE INTO settings (`key`, value, value_type, description) VALUES
('company.name', 'ALL BUSINESS', 'string', 'Nom de l entreprise figurant sur les reçus'),
('company.email', 'contact@allbusiness.cg', 'string', 'Adresse de contact'),
('company.phone', '+242 00 000 00 00', 'string', 'Téléphone de contact'),
('company.address', 'Brazzaville, Congo-Brazzaville', 'string', 'Adresse'),
('company.currency', 'XAF', 'string', 'Devise (FCFA)'),
('company.timezone', 'Africa/Brazzaville', 'string', 'Fuseau horaire'),
('company.locale', 'fr', 'string', 'Langue'),
('commission_rate_pct', '5', 'number', 'Taux de commission par défaut (%) — charge prestataire'),
('dual_validation_threshold', '500000', 'number', 'Seuil de double validation (FCFA)'),
('deposit_required_pct', '30', 'number', 'Pourcentage d acompte par défaut avant démarrage (%)'),
('closure_delay_hours', '72', 'number', 'Délai avant clôture après silence du client (heures)'),
('payment.methods.enabled', '["mtn_momo","airtel_money","bank_transfer","cash"]', 'json', 'Moyens de paiement activés'),
('notification.channels', '{"otp":"log","email":"log","sms":"log","in_app":true}', 'json', 'Canaux réellement configurés'),
('otp.expiry_minutes', '10', 'number', 'Durée de validité des codes OTP'),
('kyc.provider_documents', '["identity_document","photo","professional_info"]', 'json', 'Pièces exigées prestataire'),
('kyc.company_documents', '["identity_document","rccm","niu","company_proof"]', 'json', 'Pièces exigées entreprise'),
('receipt.footer', 'Ce reçu est généré électroniquement par ALL BUSINESS.', 'string', 'Mention figurant sur les reçus'),
('provider.eligibility.require_kyc', 'true', 'boolean', 'KYC validé requis avant affectation (règle R1)'),
('ads.pricing', '[{"days":1,"amountFcfa":2000,"label":"1 jour"},{"days":7,"amountFcfa":10000,"label":"1 semaine"},{"days":14,"amountFcfa":18000,"label":"2 semaines"},{"days":30,"amountFcfa":30000,"label":"1 mois"}]', 'json', 'Tarifs et durées de diffusion des publicités'),
('mtn_money_number', '', 'string', 'Numéro officiel MTN Money d ALL BUSINESS utilisé pour les paiements clients'),
('airtel_money_number', '', 'string', 'Numéro officiel Airtel Money d ALL BUSINESS utilisé pour les paiements clients'),
('payment_instructions', 'Envoyez le montant à l''un des numéros officiels ALL BUSINESS (MTN Money ou Airtel Money), puis transmettez la preuve de paiement avec sa référence.', 'string', 'Instructions de paiement communiquées au client');

-- Comptes de trésorerie réellement utilisés (§12.2)
INSERT IGNORE INTO financial_accounts (code, name, kind, currency, opening_balance, opening_date) VALUES
('CASH', 'Caisse', 'cash', 'XAF', 0, CURDATE()),
('BANK', 'Compte bancaire', 'bank', 'XAF', 0, CURDATE()),
('MTN', 'MTN Mobile Money', 'mtn_momo', 'XAF', 0, CURDATE()),
('AIRTEL', 'Airtel Money', 'airtel_money', 'XAF', 0, CURDATE());

-- Plan comptable MINIMAL provisoire — à valider par le comptable désigné (§12.3, is_provisional=1)
INSERT IGNORE INTO chart_of_accounts (code, label, kind, `usage`, is_provisional) VALUES
('5800', 'Caisse principale', 'asset', 'treasury', 1),
('5810', 'Banque', 'asset', 'treasury', 1),
('5820', 'MTN Mobile Money', 'asset', 'treasury', 1),
('5830', 'Airtel Money', 'asset', 'treasury', 1),
('4110', 'Clients', 'asset', 'receivable', 1),
('4210', 'Prestataires à payer', 'liability', 'payable', 1),
('4410', 'Commission ALL BUSINESS due', 'income', 'commission', 1),
('7110', 'Commissions acquises', 'income', 'revenue', 1),
('4450', 'Remboursements clients', 'expense', 'other', 1),
('1090', 'Opérations externes de trésorerie', 'asset', 'other', 1);

-- Compte SYSTEME : identité d'exécution des processus (webhooks, clôtures).
-- Sans rôle ni permission : il ne peut rien faire par lui-même.
INSERT IGNORE INTO users (public_id, account_type, first_name, last_name, password_hash, status, email_verified_at, phone_verified_at)
VALUES ('SYSTEM', 'internal', 'Processus', 'ALL BUSINESS',
        '$2a$10$systemserviceaccounthashnotusableforlogin000000000000000000000000000000000000000',
        'active', NOW(), NOW());
