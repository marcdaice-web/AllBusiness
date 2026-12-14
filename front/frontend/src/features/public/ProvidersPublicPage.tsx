// Annuaire public des prestataires — accessible sans connexion.
// Design du prototype : bandeau, filtres (recherche / ville / secteur) et cartes.
// Les données sont réelles : uniquement les prestataires validés (KYC approuvé).
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { publicProvidersApi, type PublicProvider } from '../../api/endpoints';
import { ProviderCard, PublicFooter, PublicHeader } from './PublicShell';
import './presentation.css';

export function ProvidersPublicPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [providerList, setProviderList] = useState<PublicProvider[]>([]);
  const [sectors, setSectors] = useState<{ id: number; name: string; subsectors: { id: number; name: string }[] }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('Toutes');
  const [sector, setSector] = useState(searchParams.get('sector') ?? 'Tous');

  useEffect(() => {
    setSector(searchParams.get('sector') ?? 'Tous');
  }, [searchParams]);

  /* L'annuaire s'ouvre TOUJOURS à son début (« Trouver le bon professionnel » /
     « Trouvez le professionnel adapté à votre besoin »), jamais à une position héritée
     de la page précédente (consigne : « Découvrir tous les prestataires »). */
  useEffect(() => { window.scrollTo(0, 0); }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      publicProvidersApi
        .list({
          q: query.trim() || undefined,
          sector: sector !== 'Tous' ? sector : undefined,
          city: city !== 'Toutes' ? city : undefined,
        })
        .then((data) => {
          if (cancelled) return;
          setProviderList(data.items ?? []);
          setSectors(data.sectors ?? []);
          setError('');
        })
        .catch(() => {
          if (cancelled) return;
          setProviderList([]);
          setError("L'annuaire est momentanément indisponible. Réessayez dans un instant.");
        })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 260);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, city, sector]);

  /* Villes réellement présentes dans l'annuaire + grandes villes du Congo. */
  const cities = useMemo(() => {
    const set = new Set<string>([
      'Brazzaville', 'Pointe-Noire', 'Dolisie', 'Nkayi', 'Owando', 'Madingou', 'Gamboma',
      'Impfondo', 'Sibiti', 'Kinkala', 'Oyo', 'Mossendjo', 'Ouesso', 'Loango',
    ]);
    providerList.forEach((provider) => { if (provider.city) set.add(provider.city); });
    return [...set];
  }, [providerList]);

  const backTo = sector !== 'Tous' ? '/#secteurs' : '/#prestataires';

  const updateSector = (value: string) => {
    setSector(value);
    const next = new URLSearchParams(searchParams);
    if (value === 'Tous') next.delete('sector');
    else next.set('sector', value);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="ab-pub">
      <PublicHeader active="providers" />

      <main>
        <div className="ab-banner">
          <div className="ab-pub__wrap">
            {/* « Retour » ramène à la position précédente : la section « Découvrir un
                professionnel » de l'accueil, ou « Nos domaines d'activité » quand la
                visite vient du choix d'un secteur. */}
            <Link className="ab-back-link" to={backTo}>← Retour</Link>
            <span className="ab-eyebrow">ANNUAIRE PROFESSIONNEL</span>
            <h1>Trouvez le professionnel <em>adapté à votre besoin</em></h1>
            <p>Découvrez les profils et les compétences des prestataires inscrits sur All Business.</p>
          </div>
        </div>

        <div className="ab-pub__wrap ab-listing">
          <div className="ab-listing__tools">
            <label className="ab-search-field">
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Nom, métier, spécialité ou entreprise"
                aria-label="Rechercher un prestataire"
              />
            </label>
            <label className="ab-select-field">
              <span>Ville</span>
              <select value={city} onChange={(event) => setCity(event.target.value)}>
                <option value="Toutes">Toutes les villes</option>
                {cities.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="ab-select-field">
              <span>Secteur</span>
              <select value={sector} onChange={(event) => updateSector(event.target.value)}>
                <option value="Tous">Tous les secteurs</option>
                {sectors.map((item) => <option key={item.id} value={String(item.id)}>{item.name}</option>)}
              </select>
            </label>
          </div>

          <div className="ab-results-line">
            <b>
              {loading
                ? 'Chargement…'
                : `${providerList.length} prestataire${providerList.length > 1 ? 's' : ''} trouvé${providerList.length > 1 ? 's' : ''}`}
            </b>
            <span>Profils publics</span>
          </div>

          {error ? <div className="ab-empty">{error}</div> : null}

          {!error && !loading && providerList.length === 0 ? (
            <div className="ab-empty">Aucun prestataire ne correspond à ces critères.</div>
          ) : null}

          {providerList.length > 0 ? (
            <div className="ab-provider-grid ab-provider-grid--list">
              {providerList.map((provider) => <ProviderCard key={provider.publicId} provider={provider} />)}
            </div>
          ) : null}
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
