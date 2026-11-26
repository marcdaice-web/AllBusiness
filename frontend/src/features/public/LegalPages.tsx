// Pages légales publiques (4.1) : trois documents distincts,
//   Conditions d'utilisation   /conditions
//   Confidentialité des données  /confidentialite
//   Mentions légales             /mentions-legales
// Chaque page s'ouvre TOUJOURS tout en haut (lien footer inclus) et propose,
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import './public.css';

const UPDATED = 'Octobre 2026';
/** Date de version — affichée sur les pages publiques ET dans la fenêtre du formulaire. */
export const LEGAL_UPDATED = UPDATED;

function LegalDoc({
  title,
  intro,
  showSupport = true,
  showHeaderLinks = true,
  children,
}: {
  title: string;
  intro: string;
  /** « Support » en bas à droite du footer : retiré sur Conditions et Confidentialité. */
  showSupport?: boolean;
  /** Bandeau haut « Accueil » / « Créer un compte » : retiré sur Conditions et Confidentialité. */
  showHeaderLinks?: boolean;
  children: ReactNode;
}) {
  // Ouverture TOUJOURS en haut de page, y compris depuis le footer.
  useEffect(() => { window.scrollTo(0, 0); }, []);

  return (
    <div className="public-page">
      <header className="public-nav">
        <Link to="/" className="public-nav__brand">
          <strong>ALL BUSINESS</strong>
          <span>Congo</span>
        </Link>
        <nav className="public-nav__links">
          {showHeaderLinks ? (
            <>
              <Link to="/">Accueil</Link>
              <Link to="/register" className="public-btn-outline" style={{ padding: '8px 16px' }}>Créer un compte</Link>
            </>
          ) : null}
        </nav>
      </header>

      <main className="public-doc">
        <article className="public-doc__card">
          <h1>{title}</h1>
          <p className="public-doc__updated">Version en vigueur depuis : {UPDATED}</p>
          <p>{intro}</p>
          {children}
          {/* Aucun bouton « Retour » en fin de texte juridique (correction 02/11) :
              les fenêtres des formulaires ne comportent que leur « X » de fermeture. */}
        </article>
      </main>

      <footer className="public-footer">
        <div className="public-footer__bottom" style={{ maxWidth: 'none', display: 'flex', justifyContent: 'space-between' }}>
          <span>© {new Date().getFullYear()} ALL BUSINESS</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {showSupport ? <Link to="/support-public">Support</Link> : null}
            <Link to="/support-public" style={{ color: 'var(--primary)', fontWeight: 600 }}>Service Juridique</Link>
          </div>
        </div>
        <div className="public-doc__signature">ALL BUSINESS — équipe technique</div>
      </footer>
    </div>
  );
}

/** Conditions d'utilisation -- /conditions */
/** Corps du document — partagé entre la page publique et la fenêtre du formulaire. */
export function ConditionsContent() {
  return (
    <>
      <h2>1. Objet de la plateforme</h2>
      <p>
        ALL BUSINESS est une plateforme de mise en relation économique qui encadre la fourniture de
        services entre clients, entreprises et prestataires en République du Congo. Elle gère les
        demandes, les ordres de mission, les paiements et les reçus. La devise de référence est le
        franc CFA (FCFA).
      </p>

      <h2>2. Comptes et vérification d'identité</h2>
      <ul>
        <li>Quatre familles de comptes : client particulier, client entreprise/organisation, tiers, prestataire.</li>
        <li>
          Toute mission nécessite un dossier de vérification d'identité (KYC) validé. L'ouverture ou la
          ré-ouverture d'un dossier crée une nouvelle version : les versions précédentes ne sont jamais écrasées.
        </li>
        <li>
          Refus ou demande de compléments : le motif est notifié au titulaire du compte et conservé dans
          l'historique.
        </li>
      </ul>

      <h2>3. Demandes et ordres de mission</h2>
      <ul>
        <li>Une demande de service décrit le besoin, le lieu, les dates souhaitées et les contraintes éventuelles.</li>
        <li>
          Elle est reprise et précisée par un agent interne. L'ordre de mission ainsi produit — montant,
          échéancier, obligations, conditions de démarrage et de clôture — est versionné et opposable.
        </li>
        <li>Le démarrage effectif est bloqué tant que l'acompte convenu n'est pas confirmé encaissé.</li>
      </ul>

      <h2>4. Paiements, reçus et reversements</h2>
      <ul>
        <li>
          Moyens acceptés : MTN Mobile Money, Airtel Money, virement bancaire, caisse. Chaque encaissement
          génère un reçu numéroté, consultable et vérifiable (référence, montant, statut).
        </li>
        <li>
          Les opérations financières au-delà des seuils configurés exigent une double validation : l'agent
          qui enregistrée n'est jamais celui qui valide.
        </li>
        <li>
          Une commission est déduite du reversement du prestataire : <strong>à partir de 5&nbsp;%, variable
          selon la mission</strong>, et toujours communiquée avant tout engagement.
        </li>
        <li>
          Après l'annonce de fin de prestation, le client dispose de 72 heures pour confirmer l'exécution ou
          signaler un problème. Passé ce délai, la mission se clôture automatiquement.
        </li>
      </ul>

      <h2>5. Réclamations et support</h2>
      <p>
        Toute réclamation est enregistrée avec une référence, recevable et escaladable au superviseur.
        Les échanges liés à un dossier sont conservés ; les notes internes des agents ne sont pas visibles
        des clients.
      </p>

      <h2>6. Rôles et responsabilités</h2>
      <p>
        ALL BUSINESS encadre le processus mais n'est pas partie au contrat commercial entre les
        parties ; elle garantit la traçabilité des étapes et la sécurité des fonds confiés. Les agents
        internes agissent dans la limite de leurs permissions ; toute action est attribuée nominativement.
      </p>

      <h2>7. Évolution des conditions</h2>
      <p>
        Ces conditions peuvent évoluer ; la version applicable est celle affichée ici. Les changements
        substantiels seront signalés aux comptes par notification interne.
      </p>
    </>
  );
}

/** Page publique — /conditions */
export function ConditionsPage() {
  const doc = LEGAL_DOCS.conditions;
  return (
    <LegalDoc title={doc.title} intro={doc.intro} showSupport={doc.showSupport} showHeaderLinks={doc.showHeaderLinks}>
      <doc.Content />
    </LegalDoc>
  );
}

/** Corps du document — partagé entre la page publique et la fenêtre du formulaire. */
export function PrivacyContent() {
  return (
    <>
      <h2>1. Données collectées</h2>
      <ul>
        <li>Coordonnées d'identification : nom, prénom, e-mail, téléphone, raison sociale pour les entreprises.</li>
        <li>Contenu des demandes, missions, paiements et échanges liés à un dossier.</li>
        <li>Pièces justificatives transmises pour la vérification d'identité (KYC).</li>
      </ul>

      <h2>2. Finalités</h2>
      <ul>
        <li>Traitement des demandes, exécution des missions, encaissements, reversements et reçus.</li>
        <li>Vérification d'identité et prévention de la fraude.</li>
        <li>Support, réclamations et obligation de conservation comptable.</li>
      </ul>

      <h2>3. Protection des pièces sensibles</h2>
      <ul>
        <li>
          Les pièces justificatives (identité, habilitations, documents d'entreprise RCCM/NIU) sont
          stockées hors des répertoires accessibles au web public ; leur consultation est contrôlée par
          des droits stricts et journalisée.
        </li>
        <li>Un utilisateur n'accède qu'à ses propres dossiers, sauf droit explicite (agents habilités, auditeurs).</li>
        <li>
          Les actions sensibles (décisions KYC, paiements, changements de statut, consultations de documents)
          font l'objet d'une tracée d'audit avec acteur, motif et horodatage.
        </li>
        <li>Aucune donnée privée n'est mise en cache côté navigateur au-delà du strict nécessaire à la session.</li>
      </ul>

      <h2>4. Durée de conservation</h2>
      <p>
        Les dossiers de vérification d'identité sont proposés pour une conservation de cinq ans après la
        fin de la relation commerciale, sous réserve de la validation juridique définitive de cette durée.
      </p>

      <h2>5. Vos droits</h2>
      <p>
        Vous pouvez demander l'accès, la rectification ou la suppression de vos données via le formulaire
        de contact ou le support public. Certaines données comptables et d'audit ne peuvent être supprimées
        avant l'expiration de leur obligation légale de conservation.
      </p>
    </>
  );
}

/** Page publique — /confidentialite */
export function PrivacyPage() {
  const doc = LEGAL_DOCS.confidentialite;
  return (
    <LegalDoc title={doc.title} intro={doc.intro} showSupport={doc.showSupport} showHeaderLinks={doc.showHeaderLinks}>
      <doc.Content />
    </LegalDoc>
  );
}

/** Corps du document — partagé entre la page publique et la fenêtre du formulaire. */
export function LegalNoticeContent() {
  return (
    <>
      <h2>1. Éditeur</h2>
      <ul>
        <li>Dénomination : ALL BUSINESS.</li>
        <li>Activité : plateforme de mise en relation économique.</li>
        <li>Siège : Brazzaville, République du Congo.</li>
        <li>Contact : contact@allbusiness.cg et via le formulaire de la page d'accueil.</li>
      </ul>

      <h2>2. Responsable de la publication</h2>
      <p>La direction de ALL BUSINESS est responsable de la publication des contenus de ce site.</p>

      <h2>3. Hébergement et technique</h2>
      <p>
        La plateforme est hébergée sur une infrastructure sécurisée ; les sauvegardes et les journaux
        techniques sont conservés dans les conditions décrites dans la politique de confidentialité.
      </p>

      <h2>4. Propriété intellectuelle</h2>
      <p>
        L'ensemble des contenus (textes, éléments graphiques, logiciels) est protégé. Toute reproduction
        non autorisée est interdite.
      </p>

      <h2>5. Documents complémentaires</h2>
      <p>
        Les conditions d'utilisation et la politique de confidentialité des données sont publiées
        séparément sur ce site et complètent les présentes mentions.
      </p>
    </>
  );
}

/** Page publique — /mentions-legales */
export function LegalNoticePage() {
  const doc = LEGAL_DOCS['mentions-legales'];
  return (
    <LegalDoc title={doc.title} intro={doc.intro} showSupport={doc.showSupport} showHeaderLinks={doc.showHeaderLinks}>
      <doc.Content />
    </LegalDoc>
  );
}

/** Clé d'un document juridique (partagé pages publiques + fenêtre du formulaire). */
export type LegalDocKey = 'conditions' | 'confidentialite' | 'mentions-legales';

/**
 * Source unique des 3 documents juridiques : titres, introductions et corps.
 *
 * Les pages publiques (/conditions, /confidentialite, /mentions-legales) ET la fenêtre
 * ouverte depuis le formulaire d'inscription lisent CE tableau : la fenêtre affiche donc
 * le document DIRECTEMENT dans le formulaire — clic immédiat, aucun iframe, aucune
 * navigation réseau, aucune perte de saisie (demande du 03/11).
 */
export const LEGAL_DOCS: Record<
  LegalDocKey,
  { title: string; intro: string; showSupport: boolean; showHeaderLinks: boolean; Content: () => ReactNode }
> = {
  conditions: {
    title: "Conditions d'utilisation",
    intro:
      "Les présentes conditions encadrent l'utilisation de la plateforme ALL BUSINESS par les visiteurs, clients, entreprises et prestataires. Elles se lisent avec la politique de confidentialité et les mentions légales, publiées séparément sur ce site.",
    showSupport: false,
    showHeaderLinks: false,
    Content: ConditionsContent,
  },
  confidentialite: {
    title: 'Confidentialité des données',
    intro:
      'La présente politique décrit quelles données ALL BUSINESS collecte, pourquoi, combien de temps elles sont conservées et comment elles sont protégées.',
    showSupport: false,
    showHeaderLinks: false,
    Content: PrivacyContent,
  },
  'mentions-legales': {
    title: 'Mentions légales',
    intro: "Informations légales relatives à l'éditeur et à l'hébergement de la plateforme ALL BUSINESS.",
    showSupport: true,
    showHeaderLinks: true,
    Content: LegalNoticeContent,
  },
};
