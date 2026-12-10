ALL BUSINESS — PROTOTYPE INTERACTIF

CONTENU
- index.html : structure des pages et sections.
- styles.css : mise en forme responsive.
- app.js : navigation, interactions et parcours utilisateur.
- api.js : API JavaScript de démonstration avec données fictives.

OUVRIR LE PROTOTYPE
1. Décompresser le dossier.
2. Ouvrir index.html dans un navigateur récent (Chrome, Edge ou Firefox).
3. Une connexion Internet est recommandée pour charger les images distantes et la police.

PARCOURS À TESTER
1. Accueil > Voir le profil d'un prestataire.
2. Profil public > Contacter ce prestataire.
3. Sélectionner Client particulier ou Client entreprise.
4. Continuer > Créer un compte, ou J'ai déjà un compte.
5. Dans le formulaire de connexion, utiliser le lien Créer un compte : le formulaire correspondant au type sélectionné doit réapparaître.
6. Utiliser les boutons Retour pour revenir aux étapes précédentes.
7. Essayer la recherche et les filtres des prestataires et des promotions.

À PROPOS DE L'API
api.js expose window.AllBusinessAPI avec les méthodes getProviders, getProviderBySlug, getProducts, register, login et createServiceRequest. Les opérations sont simulées dans le navigateur pour permettre une validation visuelle et fonctionnelle. Il ne s'agit pas d'une API de production ni d'une connexion à la base de données All Business. Les profils, notes, avis et annonces sont des données fictives de démonstration.

LIMITES VOLONTAIRES
- Aucun numéro personnel de prestataire n'est exposé dans le profil public.
- Les photos viennent d'URLs distantes et nécessitent une connexion Internet.
- Les formulaires n'envoient aucune donnée à un serveur réel.
- Le formulaire de connexion est simulé ; ne pas utiliser de vrais identifiants.
- La création de compte et la création de demande sont conservées uniquement dans la mémoire de la page pendant la démonstration.
