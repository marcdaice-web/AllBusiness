// Enveloppe des formulaires publics de connexion / inscription : carte scindée
// (panneau bleu + panneau de formulaire), sans modifier la logique des
// formulaires existants (comptes, rôles, validations et redirections inchangés).
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PublicFooter, PublicHeader } from './PublicShell';
import './presentation.css';

interface PublicAuthLayoutProps {
  mode: 'login' | 'register';
  children: ReactNode;
}

export function PublicAuthLayout({ mode, children }: PublicAuthLayoutProps) {
  const isLogin = mode === 'login';
  return (
    <div className="ab-pub ab-auth-public">
      <PublicHeader />
      <main className="ab-contact">
        <div className="ab-contact__layout">
          <aside className="ab-contact__aside">
            <Link className="ab-brand ab-brand--light" to="/" aria-label="ALL BUSINESS — accueil">
              <span className="ab-brand__logo-wrap"><img className="ab-brand__logo" src="/img/logo-officiel.jpg" alt="Logo All Business" width={371} height={226} loading="lazy" decoding="async" /></span>
              <span className="ab-brand__name">
                ALL <b>BUSINESS</b>
                <small>La mise en relation, autrement</small>
              </span>
            </Link>
            <span className="ab-eyebrow">VOTRE ESPACE ALL BUSINESS</span>
            <h2>{isLogin ? 'Ravi de vous retrouver.' : 'Votre projet commence ici.'}</h2>
            <p>
              {isLogin
                ? "Connectez-vous pour retrouver votre espace et poursuivre vos démarches."
                : "Créez votre compte pour transmettre votre demande et bénéficier de l'accompagnement All Business."}
            </p>
            <div className="ab-contact__aside-note">Un parcours simple, un interlocuteur et un suivi organisé.</div>
          </aside>
          <div className="ab-contact__panel ab-auth-panel">
            <Link className="ab-back-link" to="/">← Retour à l'accueil</Link>
            {children}
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
