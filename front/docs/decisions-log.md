# Registre des décisions — ALL BUSINESS

Source : section 25 du document de conception. État mis à jour par Freebuff (2026-10-23).

| Sujet | Règle retenue ou proposée | État |
|---|---|---|
| Commission | 5 %, à la charge du prestataire, déduite du reversement | Valeur initiale configurable (`settings.commission_rate_pct`) ; figée sur chaque mission |
| Double validation | Seuil proposé de 500 000 FCFA | Règle retenue ; montant configurable (`settings.dual_validation_threshold`) ; montant défini par mission |
| Acompte | Mission bloquée jusqu'à confirmation de l'acompte requis | Règle retenue ; montant/percentage par mission |
| MTN Mobile Money | Intégration prévue | Dépend des accès opérateur — **adaptateur + parcours manuel actif, API réelle non branchée** |
| Airtel Money | Intégration prévue | Dépend des accès opérateur — **adaptateur + parcours manuel actif, API réelle non branchée** |
| Confirmation manuelle | Vérification par un agent autorisé si l'API n'est pas disponible | Prévue (statut `manual` sur la confirmation) |
| Capture d'écran | Ne suffit pas à confirmer un paiement | Règle de sécurité appliquée |
| Clôture après silence du client | Délai proposé de 72 h après preuve de fin | Configurable (`settings.closure_delay_hours`) |
| OTP | SMS privilégié ; e-mail en repli pour la vérification de l'adresse | À configurer — canal SMS **non branché** (fournisseur à choisir), canal de développement actif |
| Conservation KYC | Cinq ans après la fin de la relation | Validation juridique requise — purge non implémentée |
| Plan comptable | À valider par le comptable désigné par ALL BUSINESS | **À définir** — plan minimal proposé en seed, marqué `provisional` |
| Architecture | Monolithe modulaire | Proposition technique retenue |
| Frontend | React, TypeScript, HTML5, CSS3 | Proposition technique retenue |
| Backend | Node.js, TypeScript, Express | Proposition technique retenue |
| Base de données | MySQL | Proposition technique retenue (MySQL 9.x) |

## Points ouverts signalés (section 24.4 — rien n'est présenté comme définitif)

- Client « tiers » : règles à préciser avant activation → profil `client_tier` créé mais **inactif**.
- Règle de calcul de commission sur remboursements partiels : proposition à valider.
- Durée de conservation des documents KYC : validation juridique requise.
- Fournisseur OTP/SMS et fournisseur d'e-mail : à choisir ( Gravity / opérateur local ).
- Comptes marchands MTN/Airtel : à obtenir auprès des opérateurs.
