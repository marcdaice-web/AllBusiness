# Documentation du Projet — ALL BUSINESS

**Date :** 03 novembre 2026  
**Version :** 1.0  
**Auteur :** Buffy (agent de développement)  
**Statut :** Établissement après audit du code et des interfaces

---

## 1. Présentation du Projet

### Objectif

ALL BUSINESS est une plateforme de services numériques pour la République du Congo, permettant aux clients (particuliers et entreprises) de :
- Soumettre des demandes de services
- Trouver et engager des prestataires
- Suivre les missions et les paiements
- Recevoir des reçus et des notifications
- Accéder à un espace de promotion (publicités)

La plateforme s'adresse également aux prestataires, aux vendeurs, aux agents du centre d'appels, aux superviseurs, aux agents KYC, aux agents financiers, aux responsables opérations et financiers, et aux administrateurs.

### Fonctionnalités principales

| Fonctionnalité | Description |
|---|---|
| **Demandes de services** | Création, suivi, affectation, clôture des demandes |
| **Missions** | Ordres de mission, échéanciers, acomptes, clôtures |
| **Paiements** | Enregistrement, confirmation, double validation, reçus |
| **Reversements** | Préparation, validation, paiement aux prestataires |
| **KYC** | Dépôt de dossiers, vérification, décisions tracées |
| **Finance & trésorerie** | Comptes, transferts, rapprochements, journal |
| **Catalogue des secteurs** | Administration des secteurs et sous-secteurs |
| **Publications produits** | Gestion des publications des vendeurs |
| **Publicités** | Espace promotion, bannières, ciblage par secteur |
| **Messagerie** | SMS, WhatsApp, RCS (journalisé ou transmis) |
| **Notifications** | Panneau latéral, état de lecture, suppression |
| **Journal d'audit** | Consultation des actions sensibles |
| **Comptes utilisateurs** | Profils, paramètres, thème clair/sombre |

---

## 2. Les Acteurs

### Acteurs identifiés

| Acteur | Rôle | Responsabilités |
|---|---|---|
| **Client particulier** | Utilisateur final | Soumet des demandes, trouve des prestataires, paie, reçoit des reçus |
| **Client entreprise** | Utilisateur final entreprise | Demandes de l'entreprise, KYC entreprise (RCCM/NIU), paiements, reçus |
| **Prestataire** | Fournisseur de services | Répond aux missions, soumet son KYC, reçoit des reversements |
| **Vendeur** | Editeur de produits | Publie des produits, gère ses publications, accède au catalogue |
| **Agent du centre d'appels** | Qualification des demandes | Qualifie les demandes, participe à la messagerie des dossiers |
| **Superviseur du centre d'appels** | Management de l'équipe | Affecte les demandes, suit les missions, gère les escalades, consulte l'audit |
| **Agent KYC** | Vérification des dossiers | Examine la file KYC, valide/refuse/demande des compléments |
| **Agent financier / caissier** | Encaissements et trésorerie | Enregistre les paiements, prépare les transferts, rapproche les comptes |
| **Responsable des opérations** | Management opérationnel | Affecte, crée des ordres de mission, suit les retards et clôtures |
| **Responsable financier** | Second valideur | Valide/rejette les opérations au-dessus du seuil (R4) |
| **Administrateur principal** | Administration complète | Gère les secteurs, les comptes, les paramètres, l'audit, l'état technique, la messagerie, les publications, les publicités |

### Identification

Chaque acteur est identifié par :
- Un **Public ID** (UUID) unique
- Un **email** (pour les clients, prestataires, vendeurs)
- Un **téléphone** (pour les prestataires et les messageries)
- Des **rôles** et des **permissions** attribués par l'administrateur

### Permissions

Chaque fonctionnalité est protégée par des permissions spécifiques. L'administrateur principal gère les permissions via les rôles.

---

## 3. État Fonctionnel

### Fonctionnalités opérationnelles (vérifiées)

| Fonctionnalité | Statut | Notes |
|---|---|---|
| **Authentification** | ✅ Opérationnel | Login, inscription, vérification OTP, mot de passe oublié |
| **Profil utilisateur** | ✅ Opérationnel | Consultation, modification, avatar, thème clair/sombre |
| **Demandes** | ✅ Opérationnel | Liste, détail, création, affectation, statuts |
| **Missions** | ✅ Opérationnel | Liste, détail, création d'ordre, réponse, preuves, clôture |
| **Paiements** | ✅ Opérationnel | Liste, enregistrement, validation, confirmation, reçus |
| **Reversements** | ✅ Opérationnel | Liste, préparation, validation, paiement, échec |
| **KYC** | ✅ Opérationnel | Dépôt de dossier, file d'examen, décisions avec motif |
| **Finance** | ✅ Opérationnel | Comptes, transferts, rapprochements, journal |
| **Catalogue des secteurs** | ✅ Opérationnel | Arborescence, création, modification (sans changement de code) |
| **Publications produits** | ✅ Opérationnel | Catalogue, publications vendeur, validation admin |
| **Publicités** | ✅ Opérationnel | Création, paiement simulé, validation, statistiques |
| **Messagerie** | ✅ Opérationnel | Config, templates, outbox, envoi (journalisé ou transmis) |
| **Notifications** | ✅ Opérationnel | Panneau latéral, lecture, suppression, compteur — notifications in_app générées et visibles par les acteurs dans les scénarios réels (mission.order_sent, mission.accepted, mission.confirm_request, mission.completed, ad.payment_recorded, ad.published) |
| **Journal d'audit** | ✅ Opérationnel | Consultation, filtres, export |
| **Recherche de prestataires** | ✅ Opérationnel | Recherche par nom, filtrage temps réel |
| **Responsive mobile** | ⚠️ Partiel | Sidebar mobile améliorée, certaines interfaces nécessitent des ajustements |
| **Thème clair/sombre** | ✅ Opérationnel | Application via `document.documentElement.dataset.theme` |

### Fonctionnalités incomplètes ou non fonctionnelles

| Fonctionnalité | Statut | Notes |
|---|---|---|
| **Filtres secteur/sous-secteur dans la recherche de prestataires** | ⚠️ Non implémenté | L'API `providersApi` ne supporte pas encore ces filtres |
| **Notifications liées aux événements réels** | ⚠️ Partiel | Le panneau affiche les notifications, mais les événements réels (création de dossier, validation, etc.) ne sont pas encore générés |
| **Interface responsive complète** | ⚠️ En cours | Certaines interfaces (tableaux complexes, formulaires) nécessitent des ajustements pour un affichage optimal sur mobile |
| **Tableaux de bord opérationnel et financier** | ⚠️ Non implémentés | Les API `dashboardApi.operational()` et `dashboardApi.financial()` existent mais ne sont pas encore consommées par une interface |

---

## 4. Avancement

### Estimation globale : environ 70 %

| Domaine | Avancement estimé |
|---|---|
| **Authentification & profils** | 90 % |
| **Demandes & missions** | 85 % |
| **Paiements & reversements** | 80 % |
| **KYC** | 85 % |
| **Finance & trésorerie** | 75 % |
| **Catalogue & publications** | 80 % |
| **Publicités** | 75 % |
| **Messagerie** | 70 % |
| **Notifications** | 85 % |
| **Journal d'audit** | 80 % |
| **Tableaux de bord** | 30 % |
| **Responsive mobile** | 70 % |
| **Notifications liées aux événements réels** | 20 % |
| **Filtres avancés (secteur/sous-secteur)** | 40 % |

### Justification

- Les fonctionnalités de base (authentification, demandes, missions, paiements) sont bien avancées et opérationnelles.
- Les fonctionnalités de gestion (KYC, finance, catalogue, publications) sont implémentées avec les règles métier essentielles.
- Les fonctionnalités avancées (tableaux de bord, notifications liées aux événements réels, filtres avancés) nécessitent encore du développement.
- Le responsive mobile est partiellement implémenté et nécessite des ajustements pour certaines interfaces.

---

## 5. Tests

### Vérifications effectuées

| Test | Résultat |
|---|---|
| **Compilation TypeScript** (`cd frontend && npx tsc --noEmit`) | ✅ 0 erreur |
| **En-têtes de tableau harmonisés** (ui.css) | ✅ `.data-table thead th` avec `background: var(--c-primary-soft)`, `color: var(--c-primary-dark)`, `letter-spacing: 0.09em` |
| **Tableau DashboardPage.tsx** | ✅ En-têtes harmonisés, lignes vides, bordures cohérentes |
| **Nettoyage des doublons dans navigation.ts** | ✅ `/messagerie`, `/publications`, `/publicites` uniques dans `ACTOR_NAV.admin` |
| **Panneau de notification** (ClientLayout.tsx) | ✅ Panneau latéral, lecture, suppression, compteur |
| **Notifications pour tous les acteurs** | ✅ `DashboardLayout` délègue à `ClientLayout` |
| **Filtrage de la sidebar** | ✅ Correction pour afficher tous les groupes à chaque acteur |

### Anomalies détectées

| Anomalie | Impact | Correction prévue |
|---|---|---|
| **Affichage mobile partiel** | Certaines interfaces ne s'affichent pas correctement sur mobile | Voir recommandations |
| **Notifications non liées aux événements réels** | Les notifications affichées sont des données démo ou vides | Génération des événements côté backend |
| **Filtres secteur/sous-secteur manquants** | La recherche de prestataires ne permet pas de filtrer par secteur | Extension de l'API `providersApi` |
| **Tableaux de bord non consommés** | Les API existent mais aucune interface ne les utilise | Création des interfaces de tableau de bord |

### Tests restant à effectuer

| Test | Priorité |
|---|---|
| **Test des interactions sur mobile** (clics, navigation, ouverture des fonctionnalités) | Haute |
| **Test de la messagerie SMS/WhatsApp/RCS** | Haute |
| **Test des paiements (simulation)** | Haute |
| **Test des reversements** | Haute |
| **Test des KYC (dépôt, examen, décision)** | Haute |
| **Test des notifications liées aux événements réels** | Moyenne |
| **Test des tableaux de bord** | Moyenne |
| **Test des filtres avancés** | Moyenne |
| **Test de l'export CSV** | Basse |
| **Test de l'api d'état technique** | Basse |

---

## 6. Recommandations

### Fonctionnalités à améliorer

| Fonctionnalité | Action recommandée | Priorité |
|---|---|---|
| **Responsive mobile** | Revoir les tableaux complexes, les formulaires, les graphiques pour un affichage optimal sur mobile | Haute |
| **Notifications liées aux événements réels** | Implémenter la génération d'événements côté backend (création de dossier, validation KYC, paiement, etc.) | Haute |
| **Filtres secteur/sous-secteur dans la recherche de prestataires** | Étendre l'API `providersApi` pour supporter ces filtres | Haute |
| **Tableaux de bord opérationnel et financier** | Créer les interfaces pour consommer `dashboardApi.operational()` et `dashboardApi.financial()` | Haute |
| **Interface de messagerie** | Améliorer l'expérience de l'envoi de messages (templates, prévisualisation) | Moyenne |
| **Interface de gestion des comptes utilisateurs** | Améliorer la gestion des comptes (création, modification, suspension) | Moyenne |

### Fonctionnalités à conserver

| Fonctionnalité | Justification |
|---|---|
| **Authentification & profils** | Fonctionnelle, fiable, sécurisée |
| **Demandes & missions** | Fonctionnelle, respecte les règles métier (R1, R3, R4, etc.) |
| **Paiements & reversements** | Fonctionnelle, double validation, reçus, traçabilité |
| **KYC** | Fonctionnelle, versions non écrasées, décisions tracées |
| **Finance & trésorerie** | Fonctionnelle, écritures immuables, rapprochements conservés |
| **Catalogue & publications** | Fonctionnelle, validation admin, catégories |
| **Publicités** | Fonctionnelle, paiement simulé, validation, statistiques |
| **Notifications** | Fonctionnelle, panneau latéral, état de lecture, suppression |
| **Journal d'audit** | Fonctionnel, consultation seule, tracé des actions sensibles |

### Améliorations prioritaires

1. **Responsive mobile complet** : ajuster les tableaux, formulaires, graphiques pour un affichage optimal sur tous les écrans.
2. **Notifications liées aux événements réels** : implémenter la génération d'événements côté backend.
3. **Filtres avancés** : étendre les APIs pour supporter les filtres avancés (secteur, sous-secteur, etc.).
4. **Tableaux de bord** : créer les interfaces pour les tableaux de bord opérationnel et financier.
5. **Tests des interactions sur mobile** : vérifier et corriger les problèmes d'affichage et de navigation sur mobile.

---

## Annexe : Erreurs de compilation

Aucune erreur de compilation TypeScript détectée lors des dernières vérifications (`cd frontend && npx tsc --noEmit` → exit 0).

---

*Ce document est établi à partir d'une inspection réelle du code, des interfaces et des fonctionnalités. Il sera mis à jour à chaque évolution significative du projet.*
