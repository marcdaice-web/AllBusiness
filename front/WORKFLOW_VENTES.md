# Workflow des ventes — ALL BUSINESS

## Vue d'ensemble

Le circuit des ventes concerne les **produits commercialisés par les vendeurs** (comptes `vendeur`). Il est indépendant du circuit des missions de prestation (services). Il couvre quatre étapes :

1. **Commande** — le client passe une commande sur une publication approuvée.
2. **Traitement** — le vendeur fait évoluer le statut de la commande.
3. **Commission** — la commission ALL BUSINESS est calculée à la création de la commande.
4. **Paiement de la commission** — le vendeur déclare ses paiements Mobile Money ; la finance vérifie.

---

## 1. Création de la commande (client → vendeur)

**Endpoint** : `POST /api/v1/products/:publicId/orders`

**Acteur** : tout utilisateur authentifié (client particulier, entreprise, etc.)

**Conditions** :
- La publication doit être `published` (approuvée par l'admin).
- Quantité ≥ 1 et ≤ 999.
- Téléphone valide (8-15 chiffres).

**Calculs automatiques** :
- `unitPrice` = prix de la publication.
- `total` = unitPrice × quantity.
- `commissionRatePct` = paramètre global `commission_rate_pct` (défaut 5 %, min 5 %).
- `commissionBp` = commissionRatePct × 100.
- `commissionAmount` = floor(total × commissionBp / 10000).
- `netSeller` = total − commissionAmount.

**Statut initial** : `received`.

**Notifications** :
- Vendeur : "Nouvelle commande" (in_app).
- Client : "Commande enregistrée" (in_app).
- Finance : "Nouvelle commande commerciale — Commission à suivre" (in_app, rôle finance_validator).

**Audit** : `product_order.created`.

---

## 2. Traitement de la commande (vendeur)

**Endpoint** : `PATCH /api/v1/products/orders/:publicId/status`

**Acteur** : vendeur propriétaire de la commande (ou admin/finance avec `sale.view_all`).

**Statuts possibles** (ordre suggéré) :
`received` → `pending` → `confirmed` → `preparing` → `shipped` → `delivered` → `completed` → `cancelled`

Le vendeur fait évoluer le statut librement (pas de machine à états stricte côté backend pour les commandes produits, contrairement aux missions). Chaque changement est audité (`product_order.status_changed`).

**Avis client** : un avis ne peut être publié que si une commande est `completed` pour ce produit par ce client (achat vérifié).

---

## 3. Commission ALL BUSINESS

La commission est **figée à la création de la commande** (taux global au moment de la commande). Elle ne change pas rétroactivement si le paramètre est modifié.

- **Montant brut** : total de la commande.
- **Commission** : total × taux (5 % à 30 % selon le barème).
- **Montant net vendeur** : total − commission.

Le vendeur consulte :
- `VendeurSales` : liste des ventes enregistrées (manuelles) + commandes.
- `VendeurRevenue` : synthèse financière (CA, commissions, net).
- `VendeurCommissions` : vue centralisée des commissions dues et déclaration de paiement.

---

## 4. Paiement de la commission par le vendeur

**Endpoint** : `POST /api/v1/products/commissions/payments`

**Acteur** : tout utilisateur authentifié (le vendeur).

**Données** :
- `amount` : montant déclaré.
- `method` : `mtn_momo` ou `airtel_money`.
- `externalReference` : référence de transaction (optionnel).
- `proofFileId` : capture d'écran (optionnel, upload via `/products/image`).

**Statut initial** : `pending`.

**Workflow finance** :
1. Le vendeur effectue le transfert Mobile Money vers le numéro officiel ALL BUSINESS (affiché dans l'interface).
2. Le vendeur déclare le paiement avec référence + preuve.
3. Le responsable financier vérifie manuellement la réception des fonds.
4. Si validé : statut → `confirmed`, le montant est déduit des commissions restant à régler.

**Calcul du solde restant** :
- `commissionDue` = somme des commissions de toutes les ventes et commandes.
- `paidAmount` = somme des paiements `confirmed`.
- `remaining` = max(0, commissionDue − paidAmount).

---

## 5. Enregistrement manuel d'une vente (hors commande)

**Endpoint** : `POST /api/v1/products/:publicId/sales`

**Acteur** : vendeur propriétaire de la publication (ou admin avec `product.review`).

Permet d'enregistrer une vente réalisée hors du circuit de commande (mise en relation directe). Le vendeur saisit :
- `saleAmountFcfa` : montant de la vente.
- `buyerName`, `buyerPhone`, `buyerEmail` : coordonnées de l'acheteur.
- `commissionRatePct` : taux de commission (5-30 %, défaut 5 %).

La commission est calculée et la vente est marquée `confirmed` immédiatement.

---

## 6. Rôles et permissions

| Permission | Rôle typique | Action |
|---|---|---|
| `product.manage_own` | vendeur | Déposer/modifier ses publications |
| `product.review` | admin | Approuver/rejeter les publications |
| `sale.record` | vendeur | Enregistrer une vente manuelle |
| `sale.view_own` | vendeur | Voir ses ventes et commandes |
| `sale.view_all` | admin/finance | Voir toutes les ventes et commandes |
| `payment.validate` | finance | Valider les paiements de commission |

---

## 7. Tables de données

| Table | Rôle |
|---|---|
| `products` | Publications des vendeurs |
| `product_categories` | Catalogue des 6 catégories officielles |
| `product_sales` | Ventes manuelles enregistrées |
| `product_orders` | Commandes passées par les clients |
| `product_reviews` | Avis clients (achat vérifié) |
| `payments` | Déclarations de paiement de commission |
| `settings` | Paramètre `commission_rate_pct` |

---

## 8. Notifications

| Événement | Destinataire | Canal |
|---|---|---|
| `product.order_received` | Vendeur | in_app |
| `product.order_created` | Client | in_app |
| `product.order_created` | Finance (finance_validator) | in_app |
| `product.review_received` | Vendeur | in_app |
| `commission_payment.declared` | Audit uniquement | — |

---

## 9. Vérifications effectuées

- Typecheck frontend + backend : ✅
- Build frontend (Vite) : ✅
- Tests d'intégration (59) : ✅
- Endpoints manuels :
  - `GET /products/categories` → 6 racines avec sous-catégories ✅
  - `GET /admin/kyc-cases` → 8 dossiers réels ✅
  - `DELETE /support/conversations/:id` → scope `me` ✅
  - `POST /kyc/cases/:id/resume` → limite de soumissions respectée ✅
  - `chatUpload` normalise `audio/webm;codecs=opus` → `audio/webm` ✅
- Visibilité mot de passe (Eye/EyeOff) ajoutée dans ClientProfilePage (particulier + entreprise) et ProviderProfilePage ✅
