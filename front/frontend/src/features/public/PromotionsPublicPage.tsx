// Espace Promotion — vue ouverte depuis « Voir toutes les annonces ».
// La liste des annonces est retirée (aucune publication vendeur) ; l'utilisateur
// est invité à revenir à l'espace Promotion de l'accueil.
import { Link } from 'react-router-dom';
import { PublicFooter, PublicHeader } from './PublicShell';
import { PromoEmpty } from './promotions';
import './presentation.css';

export function PromotionsPublicPage() {
  return (
    <div className="ab-pub">
      <PublicHeader active="promotions" />

      <main>
        <div className="ab-banner">
          <div className="ab-pub__wrap">
            <Link className="ab-back-link" to="/#promotions">← Retour</Link>
            <span className="ab-eyebrow">BOUTIQUE ET ANNONCES</span>
            <h1>Découvrez les offres <em>All Business</em></h1>
            <p>Explorez toutes les annonces et les produits publiés par les vendeurs de la plateforme.</p>
          </div>
        </div>

        <div className="ab-pub__wrap ab-listing ab-listing--promos">
          <PromoEmpty>Aucun vendeur n'a fait de publication.</PromoEmpty>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
