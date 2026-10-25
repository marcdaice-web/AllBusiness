-- Seed : rôles (§4 du cahier des charges)
INSERT IGNORE INTO roles (code, label, description, is_internal) VALUES
('client', 'Client particulier', 'Demande des services, suit ses missions et règle les sommes prévues', 0),
('client_company', 'Client entreprise', 'Demande des services pour le compte d une organisation', 0),
('client_tier', 'Client tiers', 'Profil tiers — inactif tant que ses règles ne sont pas précisées (§4.4)', 0),
('provider', 'Prestataire', 'Présente ses compétences, reçoit et exécute les missions', 0),
('agent_call', 'Agent du centre d appels', 'Enregistre, oriente et suit les demandes', 1),
('supervisor_call', 'Superviseur du centre d appels', 'Contrôle la qualité et le traitement des demandes', 1),
('agent_kyc', 'Agent KYC', 'Vérifie identité et documents', 1),
('ops_manager', 'Responsable des opérations', 'Pilote demandes et missions', 1),
('agent_finance', 'Agent financier / caissier', 'Enregistre les opérations financières', 1),
('finance_validator', 'Responsable financier', 'Second valideur des opérations sensibles', 1),
('accountant', 'Comptable', 'Contrôle les écritures et les mouvements financiers', 1),
('admin', 'Administrateur principal', 'Comptes internes, rôles et paramètres', 1),
('admin_it', 'Administrateur informatique', 'Maintenance technique', 1),
('direction', 'Direction', 'Indicateurs globaux et rapports', 1),
('auditor', 'Auditeur', 'Consultation et contrôle, sans modification', 1);
