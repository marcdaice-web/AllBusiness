// En-tête, pied de page et carte prestataire de la vitrine publique.
// Logo officiel fourni, navigation à cinq entrées, bascule de thème puis
// « Se connecter » uniquement, footer sombre. Partagés par l'accueil,
// l'annuaire public et la fiche prestataire pour éviter toute duplication.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { storeTheme } from '../../styles/theme';
import { resolveApiUrl } from '../../api/client';
import type { PublicProvider } from '../../api/endpoints';

export function initials(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function providerName(provider: PublicProvider): string {
  return provider.name || `${provider.firstName ?? ''} ${provider.lastName ?? ''}`.trim() || provider.publicId;
}

export function providerJob(provider: PublicProvider): string {
  return provider.professional?.professionalTitle || provider.specialties[0]?.name || 'Prestataire de services';
}

export function providerCompany(provider: PublicProvider): string | null {
  return provider.legalName || provider.businessName || null;
}

const NAV_ITEMS = [
  { label: 'Accueil', to: '/', match: 'home' as const },
  { label: 'Prestataires', to: '/professionnels', match: 'providers' as const },
  { label: 'Comment ça marche', to: '/#fonctionnement', match: 'process' as const },
  { label: "Secteurs d'activité", to: '/#secteurs', match: 'sectors' as const },
  { label: 'Promotions', to: '/#promotions', match: 'promotions' as const },
];

interface PublicHeaderProps {
  active?: 'home' | 'providers' | 'process' | 'sectors' | 'promotions';
  onLogin?: () => void;
}

export function PublicHeader({ active, onLogin }: PublicHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dark, setDark] = useState(
    () => typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark',
  );

  useEffect(() => { setMenuOpen(false); }, [location.pathname, location.hash]);

  const toggleTheme = () => {
    const next = dark ? 'light' : 'dark';
    storeTheme(next);
    setDark(next === 'dark');
  };

  const goLogin = () => {
    setMenuOpen(false);
    if (onLogin) onLogin();
    else navigate('/login');
  };

  return (
    <header className="ab-header">
      <Link className="ab-brand" to="/" aria-label="ALL BUSINESS — accueil">
        <img className="ab-brand__logo" src="/img/logo-officiel.jpg" alt="Logo All Business" width={371} height={226} decoding="async" />
        <span className="ab-brand__name">
          ALL <b>BUSINESS</b>
          <small>La mise en relation, autrement</small>
        </span>
      </Link>

      <button
        type="button"
        className="ab-burger"
        aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((v) => !v)}
      >
        ☰
      </button>

      <nav className={`ab-nav${menuOpen ? ' is-open' : ''}`} aria-label="Navigation principale">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.label}
            to={item.to}
            className={active === item.match ? 'is-active' : undefined}
            onClick={() => setMenuOpen(false)}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="ab-header__actions">
        <button
          type="button"
          className="ab-theme-btn"
          onClick={toggleTheme}
          aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
          title={dark ? 'Mode clair' : 'Mode sombre'}
        >
          {dark ? '☀' : '☾'}
        </button>
        <button type="button" className="ab-btn ab-btn--quiet" onClick={goLogin}>Se connecter</button>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="ab-footer" id="footer">
      <div className="ab-pub__wrap ab-footer__inner">
        <Link className="ab-brand ab-brand--light" to="/" aria-label="ALL BUSINESS — accueil">
          <img className="ab-brand__logo" src="/img/logo-officiel.jpg" alt="Logo All Business" width={371} height={226} loading="lazy" decoding="async" />
          <span className="ab-brand__name">
            ALL <b>BUSINESS</b>
            <small>La mise en relation, autrement</small>
          </span>
        </Link>
        <p className="ab-footer__text">
          Une plateforme pour découvrir des compétences, présenter des services et organiser des prestations.
        </p>
        <nav className="ab-footer__links" aria-label="Informations légales">
          <Link to="/conditions">Conditions légales</Link>
          <Link to="/confidentialite">Confidentialité</Link>
          <Link to="/mentions-legales">Mentions légales</Link>
        </nav>
      </div>
      <div className="ab-footer__bottom">
        <span>© {new Date().getFullYear()} <span className="ab-brand-inline">ALL <b>BUSINESS</b></span>. Tous droits réservés.</span>
        <span>Plateforme de mise en relation économique — Congo</span>
      </div>
    </footer>
  );
}

export function ProviderCard({ provider }: { provider: PublicProvider }) {
  const name = providerName(provider);
  const company = providerCompany(provider);
  const avatar = resolveApiUrl(provider.avatarUrl);
  const location = [provider.zone, provider.city].filter(Boolean).join(', ');

  return (
    <article className="ab-provider-card">
      {avatar ? (
        <img className="ab-provider-card__thumb" src={avatar} alt={`Photo de ${name}`} loading="lazy" />
      ) : (
        <span className="ab-provider-card__avatar" aria-hidden="true">{initials(name)}</span>
      )}
      <div className="ab-provider-card__info">
        <h3>{name}</h3>
        <div className="ab-provider-card__job">{providerJob(provider)}</div>
        <div className="ab-provider-card__meta">
          {location ? `Prestataire à ${location}` : 'Localisation non renseignée'}
          {company ? <><br />{company}</> : null}
        </div>
        <div className="ab-provider-card__rating">
          <span className="ab-stars">✓</span> Profil vérifié
          {provider.yearsExperience ? ` · ${provider.yearsExperience} an${provider.yearsExperience > 1 ? 's' : ''} d'expérience` : ''}
          {provider.averageRating != null && (provider.reviewCount ?? 0) > 0 ? (
            <> · <span className="ab-stars">{'★'.repeat(Math.round(provider.averageRating))}{'☆'.repeat(Math.max(0, 5 - Math.round(provider.averageRating)))}</span> {provider.averageRating.toFixed(1).replace('.', ',')} ({provider.reviewCount} avis)</>
          ) : null}
        </div>
        <Link className="ab-card-link" to={`/professionnels/${provider.publicId}`}>Voir le profil →</Link>
      </div>
    </article>
  );
}
