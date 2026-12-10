# ALL BUSINESS — Analyse du cahier des charges

> Étape 1 du plan de réalisation (section 23 du document de conception).
> Produit par **Freebuff** avant tout développement fonctionnel.

## 1. Compréhension du projet

ALL BUSINESS est une **plateforme de mise en relation économique** (Congo-Brazzaville, FCFA, français,
fuseau Africa/Brazzaville) qui centralise : les demandes de services, les missions, les communications,
les paiements (MTN Mobile Money, Airtel Money, banque, espèces), les commissions, les reversements,
les reçus et les opérations financières.

L'objet central est **la mission** : elle relie client, prestataire, demande, ordre de mission,
échéances, paiements, commissions, reversements, reçus, messages, justificatifs et historique de statuts.
Le suivi va de la demande initiale jusqu'à la clôture, avec une piste d'audit fiable.

## 2. Acteurs et permissions (résumé)

| Acteur | Rôle principal | Permissions clés | Interdits marquants |
|---|---|---|---|
| Visiteur | Découverte | Voir secteurs, s'inscrire, se connecter | Aucun accès privé |
| Client (particulier/entreprise/tiers) | Demander, suivre, payer | Créer demandes, voir SES dossiers/paiements/reçus, confirmer, réclamer | Voir les dossiers d'autres clients |
| Prestataire | Exécuter les missions | Profil, spécialités, zones, accepter/refuser, démarrer, preuves, fin | Recevoir une mission sans KYC validé |
| Agent centre d'appels | Prendre en charge | Consulter/affecter demandes, notes internes, réclamations | Initier des conversations non sollicitées |
| Superviseur call | Contrôler | Réaffectation, délais, escalade, stats | Droits financiers non automatiques |
| Agent KYC | Vérifier | File d'examens, accepter/refuser avec motif, historique de versions | Modifier les documents |
| Responsable opérations | Piloter | Ordre de mission, échéanciers, retards, preuves | Valider des paiements |
| Agent financier / caissier | Encaisser | Enregistrer paiements, moyens, références, caisse | Transformer une capture en confirmation |
| Responsable financier (2e valideur) | Valider | Approuver/rejeter au-dessus du seuil | Valider sa propre opération |
| Comptable | Contrôler | Journal, soldes, commissions, exports, rapprochement | Modifier les écritures validées |
| Admin principal | Administrer | Comptes internes, rôles, paramètres, secteurs | Effacer l'historique financier |
| Admin informatique | Maintenance | Journaux techniques, sauvegardes, config | Valider des opérations financières, voir les secrets/KYC |
| Direction | Piloter | Indicateurs calculés, rapports | Modifier les montants du tableau de bord |
| Auditeur | Contrôler | Journaux d'audit, écritures, reçus, validations | Toute modification |

## 3. Modules fonctionnels

1. **Comptes & autorisations** — inscription (téléphone/e-mail), OTP, sessions, RBAC (rôles → permissions), propriété des données, statut de compte.
2. **KYC** — dossiers par type de compte, documents, statuts (en attente / en cours / compléments / validé / refusé avec motif), versions non écrasées, stockage privé, journalisation des consultations.
3. **Catalogue & prestataires** — secteurs/sous-secteurs administrables, profils, spécialités, zones, éligibilité.
4. **Demandes & missions** — création, affectation, ordre de mission versionné, acceptation/refus, statuts contrôlés + historique, acompte bloquant le démarrage, preuves, confirmation/clôture (72 h configurables), motifs obligatoires.
5. **Paiements** — échéanciers, enregistrement (réf. interne unique, réf. externe non dupliquée), statuts contrôlés, confirmation auto (webhook idempotent) ou manuelle (sans preuve par capture seule), double validation au seuil.
6. **Commissions & reversements** — taux par défaut 5 % figé à la mission, calcul serveur (entiers FCFA), reversements liés à la mission, remboursements par écritures de correction.
7. **Finance & trésorerie** — comptes (caisse, banque, MTN MoMo, Airtel MoMo), plan de comptes paramétrable, journal équilibré débit/crédit, écritures immuables (contrepassation), dépôts/retraits, rapprochements avec écarts conservés.
8. **Reçus** — 5 types (VAL, OM, PAY, BNK, JRN), référence continue `AB-TYPE-ANNÉE-00000`, PDF via service commun, annulation traçable + remplaçant, vérification publique.
9. **Messagerie & support** — conversations liées à demande/mission, réclamations avec statuts.
10. **Notifications** — événements métier, statuts préparé/envoyé/délivré, canaux réellement configurés.
11. **Tableaux de bord & exports** — indicateurs calculés depuis les données sources, exports respectant les permissions.
12. **Paramètres & audit** — paramètres centralisés journalisés, audit des actions sensibles.

## 4. Règles métier structurantes (à faire respecter par le backend)

- **R1** — Un prestataire sans dossier KYC **validé** et compte actif ne peut recevoir ni accepter une mission (contrôlé côté API, pas seulement dans l'UI).
- **R2** — Une mission ne démarre **qu'après confirmation de l'acompte requis** (montant/percentage configurable par mission).
- **R3** — Le taux de commission (défaut **5 %**, charge prestataire) est **figé sur la mission** ; calcul serveur en entiers FCFA (BIGINT, pas de flottants).
- **R4** — Tout montant **≥ au seuil de double validation** (défaut proposé **500 000 FCFA**) exige un second valideur **différent du créateur** ; tant que non approuvé : pas de débit définitif ni d'écriture définitive.
- **R5** — Les paiements sont **idiempotents** : réf. externe unique, notifications opérateur rejouées sans double comptage.
- **R6** — Les **écritures et reçus validés ne sont ni modifiables ni supprimables** : corrections par écritures inverses liées, annulations de reçus tracées.
- **R7** — Chaque transition de statut est **validée par un automate à transitions permises** ; motif obligatoire pour mise en attente / refus / annulation / rejet KYC.
- **R8** — Les autorisations sont contrôlées **côté backend** (auth → compte actif → permission → propriété de la ressource → règles métier).
- **R9** — Les indicateurs du tableau de bord sont **calculés** à partir des écritures/transactions, jamais saisis.
- **R10** — Les opérations critiques (confirmation de paiement = transaction + écritures + commission + reçu + audit) sont **atomiques** (une seule transaction SQL).
- **R11** — La configuration (commission, seuil, acompte, clôture 72 h, canaux, coordonnées reçus) est **centralisée dans `settings`** et journalisée.

## 5. Workflows principaux

### 5.1 Demandes → Mission → Clôture
```
Client crée demande → Agent examine/affecte → Responsable ops prépare OM (versionnée)
→ OM envoyée → Prestataire accepte | refuse (motif)
→ Acompte en attente → Acompte CONFIRMÉ → Prestataire démarre
→ Preuves de fin → Fin signalée → Confirmation client (ou clôture auto après 72 h)
→ Clôture → Reversement selon échéancier
```

### 5.2 Paiement → Écritures → Reçu
```
Enregistrement (réf interne unique, réf externe anti-doublon)
→ statut initié/en attente
→ montant < seuil : confirmation agent financier   |   ≥ seuil : attente 2e valideur
→ (confirmation) transaction + commission + écritures + reçu + audit dans UNE transaction
→ statut confirmé ; échec/annulation ne comptabilise pas
→ remboursement = écritures de correction, jamais de suppression
```

## 6. Risques techniques et financiers

| Risque | Impact | Traitement retenu |
|---|---|---|
| API MTN/Airtel indisponibles (pas d'accès marchand) | Paiements non automatisés | Adaptateur de paiement abstrait + **parcours manuel** clairement identifié comme temporaire ; secrets en variables d'environnement |
| Double comptage de paiements | Sur-encaissement | Contrainte UNIQUE réf. externe + idempotence webhook + transactions SQL |
| Écritures financières modifiables | Perte d'audit | Triggers MySQL SIGNAL sur UPDATE/DELETE + contrepassation |
| OTP SMS sans fournisseur | Vérification téléphone | Circuit OTP isolé, canal « log/dév » tant que le fournisseur n'est pas branché (signalé) |
| Flottants sur les montants | Erreurs de calcul | BIGINT partout, arithmétique entière (arrondi documenté) |
| Fuite de documents KYC | Conformité | Stockage privé hors `public`, accès par permission + journalisation |
| Auto-clôture abusive | Litiges | Durée 72 h configurable + rappels + preuve de notification |
| Accumulation de fichiers incomplets | Dette | Développement par étapes, modules complets et testés avant d'ouvrir les suivants |

## 7. Ambiguïtés / points à valider (propositions, pas décisions)

1. **Client « tiers »** : règles (documents, droits, paiement) non définies → profil créé mais **inactif** (section 4.4 du cahier).
2. **Plan comptable** : structure minimale proposée (1000/1100/4000/4100/4200/5000/5100/5800…), **à valider par le comptable désigné**.
3. **Commission sur acomptes/remboursements** : proposition appliquée = commission = taux × montant encaissé, remboursements réduisent proportionnellement la commission acquise → à valider.
4. **Clôture après silence client** : 72 h proposées → paramètre `closure_delay_hours`.
5. **OTP** : SMS privé, e-mail en repli → en attendant, canal de développement (journal serveur) ; ne prouve pas la propriété du téléphone.
6. **Conservation KYC 5 ans** : à valider juridiquement (stockage conservé, purge non implémentée).
7. **Seuil double validation** : 500 000 FCFA = valeur initiale configurable.
8. **Accès opérateurs réels** : non obtenus → intégration **simulée/adapter**, jamais présentée comme réelle.

## 8. Architecture proposée (validée par cette analyse)

Monolithe modulaire : `frontend/` (React + TS + Vite, HTML5, CSS3), `backend/` (Node + TS + Express,
REST `/api/v1`, Zod, RBAC, transactions, journalisation structurée), `database/` (MySQL, migrations
versionnées), `shared/` (enums + types), `tests/` (intégration, sécurité), `docs/`, `scripts/`,
`infrastructure/`. Détail dans `docs/architecture.md`.
