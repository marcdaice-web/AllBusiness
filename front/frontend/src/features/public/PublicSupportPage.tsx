// Support public (4.1) : contacts, canaux et FAQ accessibles aux visiteurs.
import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import './public.css';

const FAQ = [
  {
    q: 'Qui peut Créer un compte ?',
    a: 'Tout particulier, toute entreprise ou organisation, ainsi que les professionnels qui souhaitent proposer leurs services. Une seule adresse e-mail par compte.',
  },
  {
    q: 'Pourquoi fournir une Pièce d\'identité (KYC) ?',
    a: 'La Vérification d\'identité protge les deux parties : aucun dossier de mission n\'est ouvert sans dossier KYC Validé. Les documents ne sont jamais accessibles publiquement et chaque consultation est journalise.',
  },
  {
    q: 'Comment se droule le paiement ?',
    a: 'En deux échéances : un acompte, obligatoire avant le Démarrage de la prestation, puis le solde après confirmation de l\'Exécution. MTN Mobile Money, Airtel Money, virement bancaire ou caisse. Chaque encaissement produit un Reçu numrot.',
  },
  {
    q: 'Comment Vérifier qu\'un Reçu est authentique ?',
    a: 'Utilisez la page  Vérifier un Reçu  : saisissez la référence numérotée figurant sur le Reçu ; le statut (mis, Annulé, REMPLACÉ) s\'affiche immdiatement.',
  },
  {
    q: 'Que se passe-t-il si la prestation me semble non conforme ?',
    a: ' la fin des travaux, vous disposez de 72 heures pour confirmer l\'Exécution ou signaler un problème. En cas de problème, la mission est mise en attente et une Réclamation est ouverte et suivie par un agent puis, si besoin, le superviseur.',
  },
  {
    q: 'Je suis prestataire : comment recevoir des missions ?',
    a: 'Complétez votre profil professionnel (spécialités, zones d\'intervention), faites valider votre dossier KYC, puis acceptez les ordres de mission proposés. La commission est prleve sur le reversement final.',
  },
];

export function PublicSupportPage() {
  const navigate = useNavigate();
  // Ouverture TOUJOURS en haut de page (lien footer inclus).
  useEffect(() => { window.scrollTo(0, 0); }, []);

  return (
    <div className="public-page">
      <header className="public-nav">
        <Link to="/" className="public-nav__brand">
          <strong>ALL BUSINESS</strong>
          <span>Congo</span>
        </Link>
        {/* Bandeau retiré  la demande (27/10) : plus  Accueil  ni  Créer un compte . */}
      </header>

      <main className="public-doc">
        <article className="public-doc__card">
          <h1>Support & aide</h1>
          <p className="public-doc__updated">Une question ? Voici comment nous joindre, et les réponses aux questions les plus frquentes.</p>

          <div className="public-support-grid">
            <div className="public-support-card">
              <span className="public-support-card__icon" aria-hidden="true"></span>
              <h3>Centre d'appels</h3>
              <p>
                Du lundi au samedi, heures ouvrables. Un agent reprend votre demande, la précise avec vous
                et suit son avancement jusqu\' la clture.
              </p>
            </div>
            <div className="public-support-card">
              <span className="public-support-card__icon" aria-hidden="true"></span>
              <h3>Messagerie dans votre compte</h3>
              <p>
                Une fois connecté, changez directement avec l'agent charg de votre dossier depuis la page
                 Réclamations & messaging  : chaque dossier dispose de son fil de discussion.
              </p>
            </div>
            <div className="public-support-card">
              <span className="public-support-card__icon" aria-hidden="true"></span>
              <h3>Vérifier un Reçu</h3>
              <p>
                Page  Vérifier un Reçu  : la référence du Reçu suffit pour confirmer son authenticit et
                son statut -- mis, Annulé ou Remplacé.
              </p>
            </div>
            <div className="public-support-card">
              <span className="public-support-card__icon" aria-hidden="true"></span>
              <h3>Réclamation formelle</h3>
              <p>
                Connectez-vous puis ouvrez une Réclamation : une référence vous est attribuée, la Réclamation
                est escaladable au superviseur et reste tracée jusqu' résolution.
              </p>
            </div>
          </div>

          <h2 style={{ marginTop: 30 }}>Questions frquentes</h2>
          {FAQ.map((item) => (
            <div className="faq-item" key={item.q}>
              <h3>{item.q}</h3>
              <p>{item.a}</p>
            </div>
          ))}

          <button type="button" className="public-doc-back public-doc-back--btn" onClick={() => navigate(-1)}>
            <span aria-hidden="true"></span> Retour
          </button>
        </article>
      </main>

      <footer className="public-footer">
        <div className="public-footer__bottom" style={{ maxWidth: 'none' }}>
          {/* Liens retirés  la demande (27/10) : seul le copyright reste. */}
          <span> {new Date().getFullYear()} <span className="ab-brand-inline">ALL <b>BUSINESS</b></span></span>
        </div>
        <div className="public-doc__signature">ALL BUSINESS  quipe technique</div>
      </footer>
    </div>
  );
}
