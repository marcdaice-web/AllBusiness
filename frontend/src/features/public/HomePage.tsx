// Page de présentation ALL BUSINESS (visiteur) — restaurée d'après les captures
// d'écran de l'ancienne page : en-tête, hero, 4 étapes, secteurs, vitrine
// « Espace promotion », choix de profil, pied de page et bascule clair/sombre.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { storeTheme } from '../../styles/theme';
import { LoginModal } from '../auth/LoginModal';
import './public.css';

/* ---------- Espace promotion : annonces présentées dans les captures ---------- */
interface ShowcaseAd {
  image: string;
  alt: string;
  name: string;
  seller: string;
  price: string;
  oldPrice?: string;
}

const SHOWCASE_COLUMNS: ShowcaseAd[][] = [
  [
    {
      image: '/img/promotion/mode-selection.jpg',
      alt: 'Sélection mode : sneakers, chemises, montres, cravates et ceintures',
      name: 'Sélection mode & accessoires',
      seller: 'All Business Mode',
      price: '25 000 FCFA',
    },
    {
      image: '/img/promotion/mode-baskets.jpg',
      alt: 'Baskets en cuir blanc',
      name: 'Baskets en cuir blanc',
      seller: 'All Business Mode',
      price: '6 000 FCFA',
      oldPrice: '7 500 FCFA',
    },
  ],
  [
    {
      image: '/img/promotion/beaute-selection.jpg',
      alt: 'Sélection beauté : soins Nivea, parfum Miss Dior, maquillage',
      name: 'Sélection beauté & soins',
      seller: 'Beauté & Soins',
      price: '18 000 FCFA',
    },
    {
      image: '/img/promotion/beaute-parfum.jpg',
      alt: 'Crème Nivea et parfum Miss Dior',
      name: 'Crème Nivea',
      seller: 'Beauté & Soins',
      price: '5 500 FCFA',
      oldPrice: '7 500 FCFA',
    },
  ],
  [
    {
      image: '/img/promotion/mode-chemises.jpg',
      alt: 'Chemises en coton et baskets en cuir blanc',
      name: 'Chemises en coton',
      seller: 'All Business Mode',
      price: '12 000 FCFA',
    },
    {
      image: '/img/promotion/mode-montres.jpg',
      alt: 'Montres classiques et cravates',
      name: 'Montre classique bracelet cuir',
      seller: 'All Business Mode',
      price: '38 000 FCFA',
      oldPrice: '45 000 FCFA',
    },
  ],
  [
    {
      image: '/img/promotion/beaute-maquillage.jpg',
      alt: 'Palette de fards à paupières',
      name: 'Palette fards',
      seller: 'Beauté & Soins',
      price: '7 000 FCFA',
      oldPrice: '10 000 FCFA',
    },
    {
      image: '/img/promotion/beaute-levres.jpg',
      alt: 'Rouge à lèvres et soins Dove',
      name: 'Rouge à lèvres',
      seller: 'Beauté & Soins',
      price: '3 500 FCFA',
      oldPrice: '5 000 FCFA',
    },
  ],
];

/* ---------- Quatre étapes « Comment ça marche » ---------- */
const STEPS = [
  {
    num: 1,
    title: 'Décrivez votre besoin',
    text: 'Créez votre compte client et décrivez votre besoin.',
  },
  {
    num: 2,
    title: "L'agent prépare la mission",
    text: 'Le dossier est composé puis transmis au bon professionnel.',
  },
  {
    num: 3,
    title: 'La mission démarre',
    text: 'Le règlement final intervient après votre confirmation.',
  },
  {
    num: 4,
    title: 'Confirmation reçue',
    text: 'Chaque paiement produit un reçu vérifiable.',
  },
];

/* ---------- Choix de profil (« Rejoignez-nous ») ---------- */
const PROFILES = [
  {
    profile: 'Client particulier',
    title: 'Je cherche un professionnel',
    text: 'Un agent trouve le bon professionnel et suit votre dossier.',
    cta: 'Créer mon espace',
    link: '/register?profile=individual',
    image: '/img/photo-client-telephone.jpg',
    alt: 'Personne tenant un téléphone affichant ALL BUSINESS et la recherche d’un prestataire',
  },
  {
    profile: 'Prestataire',
    title: 'Je propose mes services',
    text: 'Recevez des missions cadrées et soyez rémunéré en transparence.',
    cta: 'Devenir prestataire',
    link: '/register?profile=provider',
    image: '/img/photo-prestataire.jpg',
    alt: 'Prestataire en intervention technique sur une baie informatique',
  },
  {
    profile: 'Client entreprise',
    title: "Je gère les besoins d'une entreprise",
    text: 'Demandes, missions et suivi consolidés au même endroit.',
    cta: 'Compte entreprise',
    link: '/register?profile=company',
    image: '/img/photo-entreprise.jpg',
    alt: 'Équipe en réunion de travail',
  },
  {
    profile: 'Vendeur',
    title: 'Je vends mes produits',
    text: 'Présentez vos produits, recevez des commandes, encaissez avec traçabilité.',
    cta: 'Devenir vendeur',
    link: '/register?profile=vendeur',
    image: '/img/photo-vendeur-boutique.jpg',
    alt: 'Vendeuse dans sa boutique, vaisselle et céramiques exposées',
  },
];

function IconUserPlus() {
  return (
    <svg
      className="public-btn__icon"
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <line x1="19" y1="8" x2="19" y2="14" />
      <line x1="22" y1="11" x2="16" y2="11" />
    </svg>
  );
}

function IconLogin() {
  return (
    <svg
      className="public-btn__icon"
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
      <polyline points="10 17 15 12 10 7" />
      <line x1="15" y1="12" x2="3" y2="12" />
    </svg>
  );
}

export function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dark, setDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark',
  );
  const [showBackTop, setShowBackTop] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  /* Bascule clair / sombre : même préférence que le reste de l'application. */
  const toggleTheme = () => {
    const next = dark ? 'light' : 'dark';
    storeTheme(next);
    setDark(next === 'dark');
  };

  /* Bouton flottant « revenir en haut » (visible dès que l'on quitte le hero). */
  useEffect(() => {
    const onScroll = () => setShowBackTop(window.scrollY > 260);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /* Apparition des cartes au défilement (comme sur l'ancienne page). */
  useEffect(() => {
    const nodes = rootRef.current?.querySelectorAll<HTMLElement>('.reveal');
    if (!nodes?.length) return;
    if (typeof IntersectionObserver !== 'function') {
      nodes.forEach((n) => n.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -40px 0px', threshold: 0.08 },
    );
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, []);

  const goTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  return (
    <div className="public-page public-page--presentation" ref={rootRef}>
      <header className="public-nav">
        <a className="public-nav__brand" href="#top" aria-label="ALL BUSINESS — haut de la page">
          <span className="public-nav__brand-text">
            <strong>ALL BUSINESS</strong>
            <small>Plateforme de mise en relation économique</small>
          </span>
        </a>

        <nav className={`public-nav__links${menuOpen ? ' is-open' : ''}`} aria-label="Actions du compte">
          <button
            type="button"
            className="public-nav__theme"
            onClick={toggleTheme}
            aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            title={dark ? 'Mode clair' : 'Mode sombre'}
          >
            {dark ? '☀' : '☾'}
          </button>
          <button type="button" className="public-btn-login" onClick={() => { setLoginOpen(true); setMenuOpen(false); }}>
            <IconLogin /> Se connecter
          </button>
        </nav>

        <button
          type="button"
          className={`public-nav__burger${menuOpen ? ' is-open' : ''}`}
          aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <span />
          <span />
          <span />
        </button>
      </header>

      <section className="public-hero" id="top">
        <div className="public-hero__inner">
          <h1 className="public-hero__brand">
            ALL <span className="public-hero__brand-accent">BUSINESS</span>
          </h1>
          <p className="public-hero__tagline">
            Plateforme de mise en relation <span className="public-hero__tagline-accent">économique</span> — Congo
          </p>
          <p className="public-hero__lead">
            Décrivez votre besoin : nous trouvons le bon professionnel, la mission est encadrée de bout en bout et
            chaque étape vous remet un reçu avec suivi.
          </p>
          <div className="public-hero__cta">
            <a href="#opportunites" className="public-btn-signup">
              <IconUserPlus /> Créer un compte
            </a>
            <button type="button" className="public-btn-login" onClick={() => setLoginOpen(true)}>
              <IconLogin /> Se connecter
            </button>
          </div>
        </div>

        <figure className="public-hero__visual">
          <img
            src="/img/imag_accueil.jpg"
            alt="ALL BUSINESS — prestataire, vendeur, client entreprise et client particulier connectés sur une même plateforme"
            width={1280}
            height={720}
            loading="eager"
            decoding="async"
          />
        </figure>
      </section>

      <section className="public-section" id="fonctionnement">
        <div className="public-section__head">
          <span className="eyebrow eyebrow--big">Principes</span>
          <h2>Comment ça marche</h2>
          <p>Quatre étapes, aucune zone d'ombre.</p>
        </div>
        <div className="public-steps public-grid4">
          {STEPS.map((step) => (
            <article className="public-step reveal" key={step.num}>
              <div className="public-step__head">
                <div className="public-step__num">{step.num}</div>
                <h3>{step.title}</h3>
              </div>
              <p>{step.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="public-section" id="secteurs">
        <div className="public-section__head">
          <span className="eyebrow eyebrow--big">Secteur d'activité</span>
        </div>
        <p className="public-sentence">
          Du bâtiment à la mode, en passant par l'informatique, le transport et la santé, ALL BUSINESS réunit les
          professionnels de tous les secteurs d'activité.
        </p>
      </section>

      <section className="public-section public-showcase-section" id="annonces">
        <div className="public-section__head">
          <span className="eyebrow eyebrow--big">Espace promotion</span>
          <h2 className="public-showcase__title">Les annonces des vendeurs</h2>
          <p>Découvrez les produits réellement publiés par les vendeurs de la plateforme.</p>
        </div>
        <div className="public-showcase">
          {SHOWCASE_COLUMNS.map((cards, columnIndex) => (
            <div className="showcase-col" key={columnIndex}>
              <div
                className={`showcase-track${columnIndex % 2 === 1 ? ' is-reverse' : ''}`}
                style={{ animationDuration: `${32 + columnIndex * 6}s` }}
              >
                {[0, 1].map((group) => (
                  <div className="showcase-track__group" key={group} aria-hidden={group === 1}>
                    {cards.map((card) => (
                      <div className="showcase-track__item" key={`${card.name}-${group}`}>
                        <article className="showcase-card">
                          <div className="showcase-card__media">
                            <img src={card.image} alt={card.alt} loading="lazy" />
                          </div>
                          <div className="showcase-card__body">
                            <strong className="showcase-card__name">{card.name}</strong>
                            <span className="showcase-card__seller">{card.seller}</span>
                            <span className="showcase-card__prices">
                              {card.oldPrice ? <s className="showcase-card__old">{card.oldPrice}</s> : null}
                              <span className="showcase-card__new">{card.price}</span>
                            </span>
                          </div>
                        </article>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="public-section" id="opportunites">
        <div className="public-section__head">
          <span className="eyebrow eyebrow--big">Rejoignez-nous</span>
        </div>
        <p className="public-choices__intro">Choisissez votre profil pour accéder au formulaire adapté.</p>
        <div className="public-choices">
          {PROFILES.map((item) => (
            <article className="public-choice reveal" key={item.profile}>
              <div className="public-choice__media">
                <img src={item.image} alt={item.alt} loading="lazy" />
              </div>
              <div className="public-choice__body">
                <span className="public-choice__profile">{item.profile}</span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
                <Link className="public-choice__cta" to={item.link}>
                  {item.cta} <span aria-hidden="true">→</span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <footer className="public-footer">
        <div className="public-footer__legal">
          <div className="public-footer__identity">
            <p className="public-footer__brand">ALL BUSINESS</p>
            <p>Plateforme de mise en relation économique</p>
          </div>
        </div>
        <div className="public-footer__bottom">
          <span>© {new Date().getFullYear()} ALL BUSINESS. Tous droits réservés.</span>
        </div>
      </footer>

      {showBackTop ? (
        <button type="button" className="public-back-top" aria-label="Revenir en haut" onClick={goTop}>
          ↑
        </button>
      ) : null}

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </div>
  );
}
