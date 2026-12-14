// Trouver un prestataire — annuaire réel des prestataires (secteurs, sous-secteurs,
// localisation et mode d'intervention), avec accès au profil et dépôt d'une demande.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import {
  providersApi,
  type ProviderProfile,
  type ProviderRow,
} from '../../api/endpoints';
import {
  CAlert,
  CEmpty,
  CModal,
  CPageHead,
  CPanel,
  CSpinner,
  ProviderAvatar,
  StatusBadge,
  errorMessage,
} from './client-ui';

interface SectorOption {
  id: number;
  name: string;
  subsectors: { id: number; name: string }[];
}

interface Filters {
  q: string;
  sector: string;
  subsector: string;
  country: string;
  city: string;
  quartier: string;
  mode: string;
}

const EMPTY_FILTERS: Filters = { q: '', sector: '', subsector: '', country: '', city: '', quartier: '', mode: '' };
const COUNTRIES = ['Congo', "République démocratique du Congo", 'Cameroun', 'Gabon', 'Tchad', 'République centrafricaine'];

function providerName(row: ProviderRow): string {
  const person = `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim();
  return row.legal_name || row.business_name || person || row.public_id;
}

function profileName(p: ProviderProfile): string {
  const person = `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim();
  return p.legalName || p.businessName || person || p.publicId;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function areasOf(row: { service_areas?: string | null }): string[] {
  return (row.service_areas ?? '').split(' · ').map((a) => a.trim()).filter(Boolean);
}

function locationLabel(area: string): string {
  return area.replace(/\s+—\s+/g, ', ');
}

/** Modes déclarés : « à distance » ou « freelance » s'ils figurent dans la présentation,
 *  sinon « chez le client » (le prestataire déclare ses zones d'intervention). */
function modesOf(text: string): string[] {
  const n = normalize(text);
  const modes: string[] = [];
  if (/distance|remote|en ligne|visio/.test(n)) modes.push('a-distance');
  if (/freelance|independant|auto-entrepreneur/.test(n)) modes.push('freelance');
  if (/domicile|chez le client|deplacement|sur site|intervention/.test(n) || modes.length === 0) modes.push('chez-le-client');
  return modes;
}

/** Mode déclaré à l'inscription (profile_details.workMode) — repli sur la présentation. */
function modesOfRow(row: ProviderRow): string[] {
  const declared = normalize(row.work_mode ?? '');
  if (declared === 'distance') return ['a-distance'];
  if (declared === 'onsite') return ['chez-le-client'];
  if (declared === 'freelance') return ['freelance'];
  return modesOf(`${row.bio ?? ''} ${row.legal_name ?? ''} ${row.business_name ?? ''} ${row.service_areas ?? ''}`);
}

export function ClientProvidersPage() {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);
  const [rows, setRows] = useState<ProviderRow[]>([]);
  const [sectors, setSectors] = useState<SectorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);

  const load = useCallback(async (filters: Filters) => {
    setLoading(true);
    setError('');
    try {
      const data = await providersApi.search({
        q: filters.q.trim() || undefined,
        sector: filters.sector || undefined,
        subsector: filters.subsector || undefined,
      });
      setRows(Array.isArray(data?.items) ? data.items : []);
      setSectors(Array.isArray(data?.sectors) ? data.sectors : []);
    } catch (err) {
      setError(errorMessage(err, 'Annuaire des prestataires indisponible.'));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(applied); }, [applied, load]);

  const selectedSector = useMemo(
    () => sectors.find((s) => String(s.id) === draft.sector) ?? null,
    [sectors, draft.sector],
  );

  const visible = useMemo(() => {
    const city = normalize(applied.city.trim());
    const quartier = normalize(applied.quartier.trim());
    const country = normalize(applied.country.trim());
    return rows.filter((row) => {
      const areas = areasOf(row).map(normalize).join(' | ');
      const loc = normalize(`${row.country ?? ''} ${row.city ?? ''} ${row.zone ?? ''} ${row.service_areas ?? ''}`);
      if (country && !(loc.includes(country) || (!loc.includes('congo') && country === 'congo'))) return false;
      if (city && !(normalize(row.city ?? '').includes(city) || areas.includes(city))) return false;
      if (quartier && !(normalize(row.zone ?? '').includes(quartier) || areas.includes(quartier))) return false;
      if (applied.mode && !modesOfRow(row).includes(applied.mode)) return false;
      return true;
    });
  }, [rows, applied.city, applied.quartier, applied.country, applied.mode]);

  const search = () => setApplied({ ...draft });
  const reset = () => { setDraft(EMPTY_FILTERS); setApplied(EMPTY_FILTERS); };

  const openProfile = async (publicId: string) => {
    setProfileOpen(true);
    setProfile(null);
    setProfileError('');
    setProfileLoading(true);
    try {
      setProfile(await providersApi.profile(publicId));
    } catch (err) {
      setProfileError(errorMessage(err, 'Profil du prestataire indisponible.'));
    } finally {
      setProfileLoading(false);
    }
  };

  const requestFor = (provider: ProviderProfile | ProviderRow) => {
    const isProfile = 'publicId' in provider;
    const name = isProfile ? profileName(provider) : providerName(provider);
    const specialty = isProfile ? provider.specialties[0] : undefined;
    const location = isProfile ? provider.serviceAreas[0] ?? '' : areasOf(provider)[0] ?? '';
    const params = new URLSearchParams({
      nouvelle: '1',
      prestataire: isProfile ? provider.publicId : provider.public_id,
      titre: `Prestation avec ${name}${specialty ? ` — ${specialty.name}` : ''}`,
      description: `Bonjour, je souhaite faire appel à ${name}${specialty ? ` pour un besoin en ${specialty.name}` : ''}. ${isProfile && provider.bio ? provider.bio : ''}`.trim(),
      lieu: locationLabel(location),
      ...(specialty ? { categorieId: String(specialty.id) } : {}),
    });
    navigate(`/espace-entreprise/demandes?${params.toString()}`, { state: { from: '/espace-entreprise/prestataires' } });
  };

  return (
    <>
      <CPageHead
        eyebrow="Annuaire"
        title="Trouver un prestataire"
        subtitle="Parcourez les secteurs, sous-secteurs et services disponibles. Chaque profil est vérifié par la plateforme avant de recevoir des missions."
      />

      <div className="cp-card" style={{ padding: '14px 16px', marginBottom: 16 }}>
        <p className="cp-hint" style={{ marginBottom: 6 }}>
          <strong style={{ color: 'var(--cp-ink)' }}>1. Choisissez un profil</strong> — consultez la spécialité, les zones d'intervention et les services proposés par chaque professionnel.
        </p>
        <p className="cp-hint" style={{ marginBottom: 6 }}>
          <strong style={{ color: 'var(--cp-ink)' }}>2. Décrivez votre besoin</strong> — votre demande est transmise à un agent responsable qui qualifie et suit le dossier.
        </p>
        <p className="cp-hint" style={{ margin: 0 }}>
          <strong style={{ color: 'var(--cp-ink)' }}>3. Suivez la mission</strong> — ordre de mission, acompte, exécution et reçus sont tracés de bout en bout.
        </p>
      </div>

      <section className="cp-toolbar" aria-label="Recherche de prestataires">
        <label className="cp-field cp-field--wide">
          <span>Nom du prestataire ou activité</span>
          <span className="cp-search">
            <Search size={15} />
            <input
              className="cp-input"
              value={draft.q}
              onChange={(e) => setDraft({ ...draft, q: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
              placeholder="Ex. : plombier, Atelier Papy…"
            />
          </span>
        </label>
        <label className="cp-field">
          <span>Secteur d'activité</span>
          <select
            className="cp-select"
            value={draft.sector}
            onChange={(e) => setDraft({ ...draft, sector: e.target.value, subsector: '' })}
          >
            <option value="">Tous les secteurs</option>
            {sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Sous-secteur</span>
          <select
            className="cp-select"
            value={draft.subsector}
            onChange={(e) => setDraft({ ...draft, subsector: e.target.value })}
            disabled={!selectedSector}
          >
            <option value="">{selectedSector ? 'Tous les sous-secteurs' : 'Choisir un secteur'}</option>
            {selectedSector?.subsectors.map((ss) => <option key={ss.id} value={ss.id}>{ss.name}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Pays</span>
          <select className="cp-select" value={draft.country} onChange={(e) => setDraft({ ...draft, country: e.target.value })}>
            <option value="">Tous les pays</option>
            {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Ville</span>
          <select className="cp-select" value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })}>
            <option value="">Toutes les villes</option>
            {['Brazzaville', 'Pointe-Noire', 'Dolisie', 'Nkayi', 'Owando', 'Madingou', 'Gamboma', 'Impfondo', 'Sibiti', 'Kinkala', 'Oyo', 'Mossendjo', 'Ouesso', 'Loango'].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Quartier</span>
          <input className="cp-input" value={draft.quartier} onChange={(e) => setDraft({ ...draft, quartier: e.target.value })} placeholder="Moungali" />
        </label>
        <label className="cp-field">
          <span>Mode d'intervention</span>
          <select className="cp-select" value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value })}>
            <option value="">Tous les modes</option>
            <option value="freelance">Freelance</option>
            <option value="a-distance">À distance</option>
            <option value="chez-le-client">Chez le client</option>
          </select>
        </label>
        <div className="cp-toolbar__actions">
          <button type="button" className="cp-btn cp-btn--primary" onClick={search}><Search size={15} /> Rechercher</button>
          <button type="button" className="cp-btn cp-btn--secondary cp-toolbar__reset" onClick={reset}><X size={15} /> Réinitialiser</button>
        </div>
      </section>

      {error ? <CAlert kind="error">{error}</CAlert> : null}

      {/* Annuaire provisoirement vide : seuls les prestataires dont le dossier
          KYC est validé seront publiés dans cet espace. */}
      <CEmpty icon={Search}>
        Aucun prestataire disponible pour le moment. Revenez prochainement pour découvrir nos professionnels.
      </CEmpty>

      <CModal
        open={profileOpen}
        title={profile ? profileName(profile) : 'Profil du prestataire'}
        subtitle="Profil, spécialités et zones d'intervention"
        size="lg"
        onClose={() => setProfileOpen(false)}
        footer={profile ? (
          <>
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setProfileOpen(false)}>Fermer</button>
            <button type="button" className="cp-btn cp-btn--primary" onClick={() => { setProfileOpen(false); requestFor(profile); }}>
              Soumettre une demande
            </button>
          </>
        ) : undefined}
      >
        {profileLoading ? <CSpinner label="Chargement du profil…" /> : null}
        {profileError ? <CAlert kind="error">{profileError}</CAlert> : null}
        {profile ? (
          <div>
            <div className="cp-profile-head" style={{ marginBottom: 18 }}>
              <ProviderAvatar name={profileName(profile)} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 18, fontWeight: 750 }}>{profileName(profile)}</div>
                <div className="cp-hint">{profile.specialties[0]?.name ?? 'Prestataire'} · {profile.yearsExperience ?? 0} an(s) d'expérience</div>
                <div style={{ marginTop: 7 }}>
                  <StatusBadge
                    status={profile.kycStatus ?? ''}
                    tone={profile.kycStatus === 'approved' ? 'success' : 'warning'}
                    label={profile.kycStatus === 'approved' ? 'Dossier KYC validé' : 'Vérification en cours'}
                  />
                </div>
              </div>
            </div>

            <div className="cp-form-section">
              <h3>Présentation</h3>
              <p style={{ fontSize: 13.4, color: 'var(--cp-ink-soft)' }}>{profile.bio || 'Aucune présentation renseignée.'}</p>
            </div>

            <div className="cp-form-section">
              <h3>Services proposés</h3>
              {profile.specialties.length === 0 ? <p className="cp-hint">Aucune spécialité renseignée.</p> : (
                <div className="cp-provider-card__meta">
                  {profile.specialties.map((s) => (
                    <span key={s.id} className="cp-tag">{s.sector ? `${s.sector} · ` : ''}{s.name}</span>
                  ))}
                </div>
              )}
            </div>

            <div className="cp-form-section">
              <h3>Zones d'intervention</h3>
              {profile.serviceAreas.length === 0 ? <p className="cp-hint">Aucune zone déclarée.</p> : (
                <div className="cp-provider-card__meta">
                  {profile.serviceAreas.map((a) => <span key={a} className="cp-tag"><MapPin size={11} /> {locationLabel(a)}</span>)}
                </div>
              )}
            </div>

            <CAlert kind="info">
              Le prestataire doit disposer d'un dossier KYC validé pour recevoir une mission : cette règle est appliquée par la plateforme.
            </CAlert>
          </div>
        ) : null}
      </CModal>
    </>
  );
}
