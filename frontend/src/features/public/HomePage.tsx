// Page d'accueil ALL BUSINESS : en-tête, hero, prestataires, 4 étapes, secteurs,
// promotions, Rejoignez-nous, footer. Données réelles de la plateforme :
// prestataires validés (KYC), secteurs du catalogue et annonces publiées.
// L'espace Promotion reprend la disposition du prototype interactif :
// recherche + réinitialisation + filtres sur une ligne, puis affiches.
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  catalogApi,
  publicProvidersApi,
  type CatalogNode,
  type PublicProvider,
} from '../../api/endpoints';
import { LoginModal } from '../auth/LoginModal';
import { ProviderCard, PublicFooter, PublicHeader } from './PublicShell';
import {
  PROMO_SHOWCASE,
  PromoEmpty,
  PromoShowcase,
  PromoShowcaseDetail,
  PromoToolbar,
  SHOWCASE_FILTERS,
  filterShowcase,
  type PromoFilter,
  type PromoShowcaseTile,
} from './promotions';
import './presentation.css';

/* Quatre étapes « Comment ça marche » — textes du prototype interactif. */
const STEPS = [
  { num: '01', icon: '⌕', title: 'Décrivez votre besoin', text: 'Présentez votre besoin et transmettez les informations utiles à votre demande.' },
  { num: '02', icon: '▤', title: "L'équipe prépare la mission", text: 'All Business vérifie votre dossier et organise la prise en charge.' },
  { num: '03', icon: '↗', title: 'La mission démarre', text: 'Le prestataire est mobilisé et les étapes de la mission sont suivies.' },
  { num: '04', icon: '✓', title: 'Confirmation reçue', text: "Vous êtes informé de l'avancement et de la clôture de votre demande." },
];

/* Les quatre secteurs mis en avant par le prototype. */
const FEATURED_SECTORS = [
  {
    name: 'Bâtiment',
    tagline: 'Construction, rénovation et maintenance',
    image: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Informatique',
    tagline: 'Technologie, assistance et développement',
    image: 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Transport',
    tagline: 'Déplacement, livraison et logistique',
    image: 'https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=900&q=80',
  },
  {
    name: 'Santé',
    tagline: 'Services et accompagnement spécialisé',
    image: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=900&q=80',
  },
];

/* Quatre profils « Rejoignez-nous » : photos originales du projet + destinations réelles. */
const PROFILES = [
  {
    image: '/img/photo-client-telephone.jpg',
    title: 'Client particulier',
    text: 'Je cherche un professionnel. Faites-vous accompagner dans la réalisation de vos besoins.',
    cta: 'Créer mon espace',
    link: '/register?profile=individual',
  },
  {
    image: '/img/photo-prestataire.jpg',
    title: 'Prestataire',
    text: 'Je propose mes services. Présentez vos compétences et recevez des demandes de mission.',
    cta: 'Devenir prestataire',
    link: '/register?profile=provider',
  },
  {
    image: '/img/photo-entreprise.jpg',
    title: 'Client entreprise',
    text: 'Je gère les besoins de mon entreprise avec des demandes et un suivi centralisés.',
    cta: 'Créer un compte entreprise',
    link: '/register?profile=company',
  },
  {
    image: '/img/photo-vendeur-boutique.jpg',
    title: 'Vendeur',
    text: 'Je vends mes produits. Présentez vos articles, recevez des commandes et suivez votre activité.',
    cta: 'Devenir vendeur',
    link: '/register?profile=vendeur',
  },
];

function normalize(value: string): string {
  return value.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function HomePage() {
  const location = useLocation();
  const [loginOpen, setLoginOpen] = useState(false);
  const [providers, setProviders] = useState<PublicProvider[]>([]);
  const [sectors, setSectors] = useState<CatalogNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [promoFilter, setPromoFilter] = useState<PromoFilter>('Tous');
  const [promoQuery, setPromoQuery] = useState('');
  const [selectedTile, setSelectedTile] = useState<PromoShowcaseTile | null>(null);
  const [showBackTop, setShowBackTop] = useState(false);

  /* Données réelles : vitrine prestataires + secteurs du catalogue. */
  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      publicProvidersApi.list(),
      catalogApi.sectors(),
    ]).then(([providerResult, sectorResult]) => {
      if (cancelled) return;
      if (providerResult.status === 'fulfilled') setProviders(providerResult.value.items ?? []);
      if (sectorResult.status === 'fulfilled') setSectors(sectorResult.value ?? []);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  /* Ancrages (#fonctionnement, #secteurs, #promotions, #rejoindre) depuis une autre page. */
  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.replace('#', '');
    /* Le pied de page est en bas de document : on va au bout de la page pour
       l'afficher entièrement, même après le chargement des images. */
    const scroll = () => {
      if (id === 'footer') {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
        return;
      }
      if (id === 'promotions') {
        document.getElementById(id)?.scrollIntoView({ behavior: 'auto', block: 'start' });
        return;
      }
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    window.setTimeout(scroll, 60);
    window.setTimeout(scroll, 500);
  }, [location.hash]);

  useEffect(() => {
    const onScroll = () => setShowBackTop(window.scrollY > 320);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!selectedTile) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedTile(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedTile]);

  const sectorByName = useMemo(() => {
    const map = new Map<string, CatalogNode>();
    sectors.forEach((sector) => map.set(normalize(sector.name), sector));
    return map;
  }, [sectors]);

  const otherSectors = useMemo(() => {
    const featured = new Set(FEATURED_SECTORS.map((s) => normalize(s.name)));
    return sectors.filter((sector) => !featured.has(normalize(sector.name))).slice(0, 4);
  }, [sectors]);

  const promoShowcase = useMemo(() => filterShowcase(PROMO_SHOWCASE, promoQuery, promoFilter), [promoQuery, promoFilter]);

  const featuredProviders = providers.slice(0, 3);

  return (
    <div className="ab-pub">
      <PublicHeader active="home" onLogin={() => setLoginOpen(true)} />

      <main>
        {/* ---------- HERO ---------- */}
        <section className="ab-hero ab-pub__wrap" id="accueil">
          <div>
            <span className="ab-eyebrow"><span className="ab-eyebrow__dot" /> Votre partenaire de confiance</span>
            <h1>Les bonnes compétences.<br /><em>Au bon moment.</em></h1>
            <p className="ab-hero__lead">
              All Business facilite la mise en relation entre particuliers, entreprises et professionnels.
              Décrivez votre besoin, découvrez les compétences disponibles et confiez votre demande à notre équipe.
            </p>
            <div className="ab-hero__actions">
              <Link className="ab-btn ab-btn--primary ab-btn--large" to="/#rejoindre">Créer un compte <span>→</span></Link>
              <Link className="ab-btn ab-btn--outline ab-btn--large" to="/professionnels">Découvrir les prestataires</Link>
            </div>
            <div className="ab-hero__trust">
              <span className="ab-trust-avatars"><i>AB</i><i>+</i><i>✓</i></span>
              <span>Des professionnels et des services réunis sur une même plateforme.</span>
            </div>
          </div>
          <div className="ab-hero__visual">
            <img
              className="ab-hero__image"
              src="/img/image-accueil.jpg"
              alt="Professionnels et clients ALL BUSINESS réunis sur une même plateforme"
              width={928}
              height={928}
              loading="eager"
              decoding="async"
            />
            <div className="ab-hero__deco" aria-hidden="true" />
          </div>
        </section>

        {/* ---------- PRESTATAIRES ---------- */}
        <section className="ab-section ab-pub__wrap" id="prestataires">
          <div className="ab-section__head">
            <div>
              <span className="ab-eyebrow">TROUVER UN PROFESSIONNEL</span>
              <h2>Découvrez les professionnels <em>disponibles</em></h2>
              <p>Explorez les profils, les spécialités et les réalisations des prestataires présents sur All Business.</p>
            </div>
            <Link className="ab-link-btn" to="/professionnels">Découvrir tous les prestataires <span>→</span></Link>
          </div>

          <div className="ab-empty">
            Aucun prestataire disponible pour le moment. Revenez prochainement pour découvrir nos professionnels.
          </div>
        </section>

        {/* ---------- COMMENT ÇA MARCHE ---------- */}
        <section className="ab-section ab-section--tinted" id="fonctionnement">
          <div className="ab-pub__wrap">
            <div className="ab-section__head ab-section__head--centered">
              <div>
                <span className="ab-eyebrow">SIMPLE ET ACCOMPAGNÉ</span>
                <h2>Comment fonctionne <em>All Business ?</em></h2>
                <p>Un parcours organisé pour faciliter vos demandes et assurer le suivi de vos prestations.</p>
              </div>
            </div>
            <div className="ab-process-grid">
              {STEPS.map((step) => (
                <article className="ab-process-card" key={step.num}>
                  <span className="ab-process-card__num">{step.num}</span>
                  <div className="ab-process-card__icon" aria-hidden="true">{step.icon}</div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- SECTEURS ---------- */}
        <section className="ab-section ab-pub__wrap" id="secteurs">
          <div className="ab-section__head">
            <div>
              <span className="ab-eyebrow">NOS DOMAINES D'ACTIVITÉ</span>
              <h2>Découvrez nos secteurs <em>d'activité</em></h2>
              <p>All Business réunit des professionnels de différents secteurs pour répondre à vos besoins.</p>
            </div>
          </div>
          <div className="ab-sector-grid">
            {FEATURED_SECTORS.map((sector, index) => {
              const real = sectorByName.get(normalize(sector.name));
              return (
                <Link
                  key={sector.name}
                  className="ab-sector-card"
                  to={real ? `/professionnels?sector=${real.id}` : '/professionnels'}
                  aria-label={`Voir les prestataires du secteur ${sector.name}`}
                >
                  <img src={sector.image} alt={`Secteur ${sector.name}`} loading="lazy" />
                  <span className="ab-sector-card__overlay" />
                  <span className="ab-sector-card__content">
                    <small>{String(index + 1).padStart(2, '0')}</small>
                    <b>{sector.name}</b>
                    <span>{sector.tagline}</span>
                  </span>
                </Link>
              );
            })}
          </div>
          {otherSectors.length > 0 ? (
            <div className="ab-sector-more">
              <span className="ab-sector-more__label">Autres secteurs disponibles :</span>
              {otherSectors.map((sector) => (
                <Link key={sector.id} className="ab-sector-chip" to={`/professionnels?sector=${sector.id}`}>
                  {sector.name}
                </Link>
              ))}
              <Link className="ab-sector-chip ab-sector-more__all" to="/professionnels">Tous les secteurs →</Link>
            </div>
          ) : null}
        </section>

        {/* ---------- PROMOTIONS ---------- */}
        <section className="ab-section ab-section--tinted" id="promotions">
          <div className="ab-pub__wrap">
            <div className="ab-section__head">
              <div>
                <span className="ab-eyebrow">BOUTIQUE ET ANNONCES</span>
                <h2>Espace <em>promotion</em></h2>
                <p>Quatre sélections du moment présentées par les vendeurs All Business.</p>
              </div>
              <Link className="ab-btn ab-btn--primary ab-promo-all" to="/annonces">
                Voir toutes les annonces <span aria-hidden="true">→</span>
              </Link>
            </div>

            <PromoToolbar
              query={promoQuery}
              filter={promoFilter}
              filters={SHOWCASE_FILTERS}
              onQuery={setPromoQuery}
              onFilter={setPromoFilter}
              onReset={() => { setPromoQuery(''); setPromoFilter('Tous'); }}
            />

            {promoShowcase.length === 0 ? (
              <PromoEmpty>
                Aucune annonce ne correspond à ces critères. Utilisez « Réinitialiser » pour tout afficher.
              </PromoEmpty>
            ) : (
              <PromoShowcase tiles={promoShowcase} onSelect={setSelectedTile} />
            )}
          </div>
        </section>

        {/* ---------- REJOIGNEZ-NOUS ---------- */}
        <section className="ab-join ab-pub__wrap" id="rejoindre">
          <div className="ab-join__head">
            <span className="ab-eyebrow">REJOIGNEZ-NOUS</span>
            <h2>Choisissez votre profil pour accéder à l'espace adapté.</h2>
            <p>
              Que vous recherchiez un service, proposiez vos compétences ou souhaitiez développer votre activité,
              All Business vous accompagne.
            </p>
          </div>
          <div className="ab-role-grid">
            {PROFILES.map((profile, index) => (
              <article className="ab-role-card" key={profile.title}>
                <div className="ab-role-card__media">
                  <img src={profile.image} alt={`Profil ${profile.title}`} width={1400} height={933} loading="lazy" decoding="async" />
                  <span>{String(index + 1).padStart(2, '0')}</span>
                </div>
                <div className="ab-role-card__copy">
                  <h3>{profile.title}</h3>
                  <p>{profile.text}</p>
                  <Link className="ab-role-link" to={profile.link}>{profile.cta} <span>→</span></Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>

      <PublicFooter />

      {showBackTop ? (
        <button
          type="button"
          className="ab-back-top"
          aria-label="Revenir en haut"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          ↑
        </button>
      ) : null}

      {selectedTile ? <PromoShowcaseDetail tile={selectedTile} onClose={() => setSelectedTile(null)} /> : null}

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </div>
  );
}
