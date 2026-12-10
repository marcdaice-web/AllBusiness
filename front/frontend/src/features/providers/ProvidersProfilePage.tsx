// Profil prestataire -- identité de facturation + spécialités/secteurs (7.2).
// Refonte complète : identité visuelle ALL BUSINESS, responsive.
// Suppression du payés (défaut Congo-Brazzaville), ajout des localits du Congo
// (Nkayi, Impfondo, Sibiti, Gamboma...) et conservation des zones d'intervention,
// du mode d'intervention et de la rubrique "Services proposés" avec description.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { providersApi, catalogApi, type CatalogNode } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Empty, Input, PageHeader, Spinner, Textarea } from '../../components/ui';

interface ProviderMe {
  profile: { legal_name: string | null; bio: string | null; years_experience: number | null; status: string } | null;
  specialties: { id: number; name: string; slug: string }[];
  serviceAreas: { id: number; area_name: string }[];
  eligibility: { eligible: boolean; reasons?: string[] };
}

/** Aplatit l'arborescence des secteurs pour les cases  cocher. */
function flatten(nodes: CatalogNode[], depth = 0): { id: number; name: string; depth: number; status: string }[] {
  const out: { id: number; name: string; depth: number; status: string }[] = [];
  for (const n of nodes) {
    out.push({ id: n.id, name: n.name, depth, status: n.status });
    if (n.children?.length) out.push(...flatten(n.children, depth + 1));
  }
  return out;
}

/** Localits congolaises : quartiers de Brazzaville + Nkayi, Impfondo, Sibiti, Gamboma. */
const LOCALITES = [
  'Brazzaville (Moungali)',
  'Brazzaville (Poto-Poto)',
  'Brazzaville (Maklkl)',
  'Brazzaville (Talangaï)',
  'Brazzaville (Bacongo)',
  'Brazzaville (Nkayi)',
  'Brazzaville (Impfondo)',
  'Brazzaville (Sibiti)',
  'Brazzaville (Gamboma)',
];

export function ProvidersProfilePage() {
  const { user } = useAuth();
  const [me, setMe] = useState<ProviderMe | null>(null);
  const [sectors, setSectors] = useState<{ id: number; name: string; depth: number; status: string }[]>([]);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [legalName, setLegalName] = useState('');
  const [bio, setBio] = useState('');
  const [years, setYears] = useState('');
  const [areas, setAreas] = useState('');
  const [interventionMode, setInterventionMode] = useState('');
  const [services, setServices] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, tree] = await Promise.all([
        providersApi.me() as unknown as Promise<ProviderMe>,
        catalogApi.sectors(),
      ]);
      setMe(data);
      setSectors(flatten(tree).filter((s) => s.status === 'active'));
      setChosen(new Set(data.specialties.map((s) => s.id)));
      setLegalName(data.profile?.legal_name ?? '');
      setBio(data.profile?.bio ?? '');
      setYears(data.profile?.years_experience != null ? String(data.profile.years_experience) : '');
      setAreas(data.serviceAreas.map((a) => a.area_name).join(', '));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Profil indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const toggle = (id: number) => {
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setInfo('');
    try {
      const yearsNumber = years.trim() === '' ? null : Number(years);
      await providersApi.updateMe({
        legalName: legalName.trim() || undefined,
        bio: bio.trim() || undefined,
        yearsExperience: yearsNumber,
        specialtyIds: [...chosen],
        serviceAreas: areas.split(',').map((a) => a.trim()).filter(Boolean).slice(0, 20),
        interventionMode: interventionMode.trim() || undefined,
        services: services.trim() || undefined,
      });
      setInfo('Profil professionnel Enregistré.');
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement refus.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner label="Chargement du profil professionnel..." />;

  if (!me) {
    return <Alert kind="info">Ce compte n'a pas de profil prestataire -- le profil professionnel concernée les comptes prestataires (7.2).</Alert>;
  }

  return (
    <>
      <PageHeader
        title="Mon profil professionnel"
        subtitle="Identité de facturation, spécialités par secteur, zones d'intervention et services proposés (7.2)."
      >
        <Badge status={me.profile?.status ?? 'active'} label={me.profile?.status === 'active' ? 'Actif' : 'Inactif'} />
      </PageHeader>
      {info ? <Alert kind="success">{info}</Alert> : null}
      {error ? <Alert kind="error">{error}</Alert> : null}

      <section className="card">
        <h2>Identité de facturation</h2>
        <p className="card-note">Connecté en tant que {user?.firstName} {user?.lastName} ({user?.email}).</p>
        <Input label="Raison sociale / nom professionnel" value={legalName} onChange={setLegalName} />
        <Input label="Annes d'exprience" type="number" value={years} onChange={setYears} />
        <Textarea label="Présentation" value={bio} onChange={setBio} rows={3} />
      </section>

      <section className="card">
        <h2>Spcialits (secteurs du catalogue 7.1)</h2>
        {sectors.length === 0 ? <Empty>Catalogue vide -- contactez l'administrateur.</Empty> : (
          <ul className="plain-list">
            {sectors.map((s) => (
              <li key={s.id} style={{ paddingLeft: s.depth * 20 }}>
                <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" checked={chosen.has(s.id)} onChange={() => toggle(s.id)} />
                  {s.name}
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Localisation</h2>
        <p className="card-note">
          Le payés est Congo-Brazzaville par défaut. Slectionnez vos localits de intervention.
        </p>
        <div className="chip-group">
          {LOCALITES.map((l) => (
            <span
              key={l}
              className={`chip${areas.split(',').map((a) => a.trim()).includes(l) ? ' chip--sel' : ''}`}
            >
              {l}
              {areas.split(',').map((a) => a.trim()).includes(l) ? (
                <button
                  type="button"
                  className="chip__remove"
                  aria-label={`Retirer ${l}`}
                  onClick={() => setAreas((prev) => prev.split(',').filter((a) => a.trim() !== l).join(', '))}
                >
                  
                </button>
              ) : null}
            </span>
          ))}
        </div>
        <div className="form-actions" style={{ marginTop: 12 }}>
          <Button onClick={() => setInterventionMode('chez_le_client')} disabled={!interventionMode}>
            Chez le client
          </Button>
          <Button onClick={() => setInterventionMode('domicile')} disabled={!interventionMode}>
            Domicile du prestataire
          </Button>
          <Button onClick={() => setInterventionMode('lieu_défini')} disabled={!interventionMode}>
             un lieu défini
          </Button>
        </div>
        {interventionMode && (
          <p className="card-note" style={{ marginTop: 8 }}>
            Mode d'intervention : <strong>{interventionMode === 'chez_le_client' ? 'Chez le client' : interventionMode === 'domicile' ? 'Domicile du prestataire' : ' un lieu défini'}</strong>
          </p>
        )}
      </section>

      <section className="card">
        <h2>Services proposs</h2>
        <p className="card-note">
          Brve description des services que vous proposez aux clients.
        </p>
        <Textarea
          label="Description des services proposés *"
          value={services}
          onChange={setServices}
          rows={4}
          placeholder="Ex. : dépannage, installation, maintenance..."
        />
        {services.trim() && services.trim().length < 10 && (
          <p className="card-note" style={{ color: 'var(--c-danger)' }}>
            La description doit contenir au moins 10 caractères.
          </p>
        )}
      </section>

      <section className="card">
        <h2>Zones d'intervention</h2>
        <p className="card-note">Sparez les zones par des virgules (ex.  Brazzaville Moungali, Nkayi ).</p>
        <Input label="Zones d'intervention" value={areas} onChange={setAreas} />
        {areas && areas.split(',').some((a) => a.trim().length < 2) && (
          <p className="card-note" style={{ color: 'var(--c-danger)' }}>
            Une ou plusieurs localits sont invalides.
          </p>
        )}

        <h3 style={{ marginTop: 16 }}>éligibilité aux missions (R1, 7.3)</h3>
        {me.eligibility.eligible ? (
          <Alert kind="success">ligible : votre dossier KYC est valid et votre profil est actif.</Alert>
        ) : (
          <Alert kind="warning">
            Non ligible : {me.eligibility.reasons?.join(' ; ') ?? 'raisons  consulter'}.
          </Alert>
        )}
        <div style={{ marginTop: 12 }}>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? 'Enregistrement...' : 'Enregistrer le profil'}
          </Button>
        </div>
      </section>
    </>
  );
}
