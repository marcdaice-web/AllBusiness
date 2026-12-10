// Annuaire des prestataires — recherche par nom, secteur et sous-secteur.
// Présentation : titre, phrase d'introduction, filtres, puis tableau des profils.
// (consigne du 09/11 : trois filtres maximum, réinitialisation dans la recherche)
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  providersApi,
  type ProviderDirectoryResponse,
  type ProviderRow,
} from '../../api/endpoints';
import type { ProviderProfile } from '../../api/endpoints';
import { Alert, Badge, Button, Empty, Modal, PageHeader, Spinner } from '../../components/ui';
import { formatDate } from '../../common/format';
import './providers.css';

function displayName(row: ProviderRow): string {
  const person = `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim();
  return row.legal_name || row.business_name || person || row.public_id;
}

function profileName(p: ProviderProfile): string {
  const person = `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim();
  return p.legalName || p.businessName || person || p.publicId;
}

function initials(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

const KYC_BADGE: Record<string, 'confirmed' | 'pending' | 'rejected' | 'neutral'> = {
  approved: 'confirmed',
  pending: 'pending',
  submitted: 'pending',
  rejected: 'rejected',
  draft: 'neutral',
};

export function ProvidersListPage() {
  const [rows, setRows] = useState<ProviderRow[]>([]);
  const [sectors, setSectors] = useState<{ id: number; name: string; subsectors: { id: number; name: string }[] }[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [sector, setSector] = useState('');
  const [subsector, setSubsector] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [rawResponse, setRawResponse] = useState<ProviderDirectoryResponse | null>(null);
  const [kycFilter, setKycFilter] = useState('');
  const [sort, setSort] = useState('name');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const load = useCallback(async (filters: { q: string; sector: string; subsector: string }) => {
    setLoading(true);
    try {
      const data = await providersApi.search({
        q: filters.q.trim() || undefined,
        sector: filters.sector || undefined,
        subsector: filters.subsector || undefined,
      });
      setRows(Array.isArray(data?.items) ? data.items : []);
      setSectors(
        Array.isArray(data?.sectors)
          ? data.sectors.map((s) => ({ id: s.id, name: s.name, subsectors: s.subsectors || [] }))
          : [],
      );
      setRawResponse(data ?? null);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Annuaire indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load({ q, sector, subsector }), 260);
    return () => clearTimeout(timer);
  }, [q, sector, subsector, load]);

  const selectedSector = useMemo(
    () => sectors.find((s) => String(s.id) === sector) ?? null,
    [sectors, sector],
  );

  const subsectorOptions = useMemo(() => {
    if (!selectedSector) return [];
    return selectedSector.subsectors.map((child) => ({ id: String(child.id), name: child.name }));
  }, [selectedSector]);

  const total = rawResponse?.total ?? rows.length;
  const hasFilters = Boolean(q.trim() || sector || subsector || kycFilter);

  const visibleRows = useMemo(() => {
    let list = [...rows];
    if (kycFilter) {
      list = list.filter((r) => (r.kyc_status ?? '') === kycFilter);
    }
    list.sort((a, b) => {
      const na = displayName(a).toLowerCase();
      const nb = displayName(b).toLowerCase();
      if (sort === 'name') return na.localeCompare(nb);
      return 0;
    });
    return list;
  }, [rows, kycFilter, sort]);

  const openProfile = async (publicId: string) => {
    setSelected(publicId);
    setProfile(null);
    setProfileError('');
    setProfileLoading(true);
    try {
      setProfile(await providersApi.profile(publicId));
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : 'Profil indisponible.');
    } finally {
      setProfileLoading(false);
    }
  };

  const resetFilters = () => {
    setQ('');
    setSector('');
    setSubsector('');
    setKycFilter('');
    setSort('name');
  };

  return (
    <>
      <PageHeader
        title="Trouver un prestataire"
        subtitle="Recherchez un professionnel par nom, secteur ou sous-secteur pour consulter son profil."
      />

      <section className="provider-toolbar" aria-label="Recherche et filtres des prestataires">
        <label className="provider-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Rechercher un prestataire par nom ou activité…"
            aria-label="Rechercher un prestataire par nom"
          />
          {q ? (
            <button type="button" className="provider-search__clear" onClick={() => setQ('')} aria-label="Effacer la recherche">
              <X size={15} />
            </button>
          ) : null}
        </label>
        <label className="provider-select">
          <span>Secteur</span>
          <select value={sector} onChange={(event) => { setSector(event.target.value); setSubsector(''); }}>
            <option value="">Tous les secteurs</option>
            {sectors.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </label>
        <label className="provider-select">
          <span>Sous-secteur</span>
          <select
            value={subsector}
            onChange={(event) => setSubsector(event.target.value)}
            disabled={!selectedSector}
          >
            <option value="">{selectedSector ? 'Tous les sous-secteurs' : 'Choisissez un secteur'}</option>
            {subsectorOptions.map((child) => (
              <option key={child.id} value={child.id}>{child.name}</option>
            ))}
          </select>
        </label>
        <Button type="button" variant="ghost" onClick={resetFilters} disabled={!hasFilters}>
          Réinitialiser
        </Button>
        <Button type="button" variant="secondary" onClick={() => setAdvancedOpen((v) => !v)}>
          {advancedOpen ? 'Masquer les filtres' : 'Filtres avancés'}
        </Button>
      </section>

      {advancedOpen ? (
        <section className="provider-advanced" aria-label="Filtres avancés">
          <label className="provider-select">
            <span>Statut KYC</span>
            <select value={kycFilter} onChange={(e) => setKycFilter(e.target.value)}>
              <option value="">Tous les statuts</option>
              <option value="approved">KYC validé</option>
              <option value="pending">En attente</option>
              <option value="submitted">Soumis</option>
              <option value="rejected">Rejeté</option>
            </select>
          </label>
          <label className="provider-select">
            <span>Tri</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="name">Nom (A → Z)</option>
            </select>
          </label>
        </section>
      ) : null}

      {error ? <Alert kind="error">{error}</Alert> : null}

      <div className="provider-results-head">
        <div>
          <strong>{visibleRows.length} prestataire{visibleRows.length > 1 ? 's' : ''} affiché{visibleRows.length > 1 ? 's' : ''}</strong>
          <span>{hasFilters ? 'Filtres appliqués' : 'Annuaire complet'}</span>
        </div>
        <span className="provider-results-head__hint">Profil et KYC consultables sans quitter la page.</span>
      </div>

      {loading ? <Spinner label="Chargement des prestataires…" /> : null}

      {!loading && visibleRows.length === 0 && !error ? (
        <Empty>
          {hasFilters
            ? 'Aucun prestataire ne correspond à ces critères.'
            : 'Aucun prestataire enregistré pour le moment.'}
        </Empty>
      ) : null}

      {!loading && visibleRows.length > 0 ? (
        <div className="provider-table-wrapper">
          <table className="provider-table">
            <thead>
              <tr>
                <th>Prestataire</th>
                <th>Secteur / spécialités</th>
                <th>Sous-secteur</th>
                <th>Zones d’intervention</th>
                <th>KYC</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const name = displayName(row);
                return (
                  <tr key={row.public_id}>
                    <td>
                      <div className="provider-person">
                        <span className="provider-person__avatar" aria-hidden="true">{initials(name)}</span>
                        <div>
                          <strong>{name}</strong>
                          <span className="mono">{row.public_id}</span>
                        </div>
                      </div>
                    </td>
                    <td><span className="provider-chip">{row.specialties ? row.specialties.split(' · ')[0] : '—'}</span></td>
                    <td><span className="provider-chip">{row.specialties?.split(' · ')[1] ?? '—'}</span></td>
                    <td className="provider-zones">{row.service_areas || '—'}</td>
                    <td>
                      <Badge
                        status={KYC_BADGE[row.kyc_status ?? ''] ?? 'neutral'}
                        label={row.kyc_status === 'approved' ? 'KYC validé' : row.kyc_status ?? '—'}
                      />
                    </td>
                    <td>
                      <Button type="button" variant="primary" onClick={() => void openProfile(row.public_id)}>
                        Voir le profil
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="provider-cards" aria-label="Liste des prestataires (mobile)">
        {visibleRows.map((row) => {
          const name = displayName(row);
          return (
            <article className="provider-card" key={row.public_id}>
              <div className="provider-card__head">
                <div className="provider-person">
                  <span className="provider-person__avatar" aria-hidden="true">{initials(name)}</span>
                  <div>
                    <p className="provider-card__name">{name}</p>
                    <span className="provider-card__id mono">{row.public_id}</span>
                  </div>
                </div>
                <Badge
                  status={KYC_BADGE[row.kyc_status ?? ''] ?? 'neutral'}
                  label={row.kyc_status === 'approved' ? 'KYC validé' : row.kyc_status ?? '—'}
                />
              </div>
              <p className="provider-card__line"><strong>Secteur :</strong> {row.specialties ? row.specialties.split(' · ')[0] : '—'}</p>
              <p className="provider-card__line"><strong>Sous-secteur :</strong> {row.specialties?.split(' · ')[1] ?? '—'}</p>
              <p className="provider-card__line"><strong>Zones :</strong> {row.service_areas || '—'}</p>
              <div className="provider-card__foot">
                <Button type="button" variant="primary" onClick={() => void openProfile(row.public_id)}>
                  Voir le profil
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      <p className="card-note">
        Un prestataire sans KYC validé ne peut recevoir de mission : la règle est appliquée côté serveur (R1).
      </p>

      <Modal
        open={!!selected}
        title={profile ? profileName(profile) : 'Profil du prestataire'}
        onClose={() => setSelected(null)}
      >
        {profileLoading ? <Spinner label="Chargement du profil…" /> : null}
        {profileError ? <Alert kind="error">{profileError}</Alert> : null}
        {profile ? (
          <div className="provider-profile">
            <div className="provider-profile__top">
              <div>
                <p className="provider-profile__name">{profileName(profile)}</p>
                <span className="mono">{profile.publicId}</span>
              </div>
              <Badge
                status={KYC_BADGE[profile.kycStatus ?? ''] ?? 'neutral'}
                label={profile.kycStatus === 'approved' ? 'KYC validé' : `KYC ${profile.kycStatus ?? 'inconnu'}`}
              />
            </div>
            {profile.yearsExperience != null ? (
              <p><strong>Expérience :</strong> {profile.yearsExperience} an(s)</p>
            ) : null}
            <p><strong>Présentation :</strong> {profile.bio || 'Non renseignée.'}</p>
            <div>
              <strong>Secteurs et spécialités</strong>
              {profile.specialties.length === 0 ? (
                <p className="card-note">Aucune spécialité renseignée.</p>
              ) : (
                <div className="provider-tags">
                  {profile.specialties.map((item) => (
                    <span key={item.id} className="provider-tag">
                      {item.sector ? <small>{item.sector}</small> : null}
                      {item.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div>
              <strong>Zones d’intervention</strong>
              {profile.serviceAreas.length === 0 ? (
                <p className="card-note">Aucune zone déclarée.</p>
              ) : (
                <div className="provider-tags">
                  {profile.serviceAreas.map((area) => (
                    <span key={area} className="provider-tag">{area}</span>
                  ))}
                </div>
              )}
            </div>
            <p className="card-note">Profil consulté le {formatDate(new Date().toISOString())}.</p>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
