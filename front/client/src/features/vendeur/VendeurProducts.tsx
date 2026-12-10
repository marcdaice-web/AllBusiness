// Publication de produits du vendeur (§5.1) — secteur / sous-catégorie dynamiques.
import { useState } from 'react';

type Sector = { id: string; label: string };
type Subcategory = { id: string; label: string };

const ALL_SECTORS: Sector[] = [
  { id: 'artisanat', label: 'Artisanat & Métiers d\'art' },
  { id: 'bTP', label: 'BTP & Travaux publics' },
  { id: 'commerce', label: 'Commerce & Distribution' },
  { id: 'agriculture', label: 'Agriculture & Agro-industrie' },
  { id: 'industrie', label: 'Industrie & Manufacture' },
  { id: 'transport', label: 'Transport & Logistique' },
  { id: 'hôtellerie', label: 'Hôtellerie & Restauration' },
  { id: 'technologie', label: 'Technologie & Service numérique' },
];

const SUBBY_SECTOR: Record<string, Subcategory[]> = {
  artisanat: [
    { id: 'brocantes', label: 'Brocantes & fonderies' },
    { id: 'textile', label: 'Tissus & Tapisseries' },
    { id: 'cuisine', label: 'Matériaux de cuisine' },
    { id: 'ébénisterie', label: 'Ébénisterie & Menuiserie' },
    { id: 'peinture', label: 'Peinture & Vernis' },
  ],
  'bTP': [
    { id: 'béton', label: 'Béton, ciment & charpentes' },
    { id: 'fer', label: 'Fer forgé & faïences' },
    { id: 'électricité', label: 'Electricité & Éclairage' },
    { id: 'plomberie', label: 'Plomberie & Sanitaire' },
    { id: 'maçonnerie', label: 'Maçonnerie & Enduit' },
  ],
  commerce: [
    { id: 'auberges', label: 'Auberges de jeunesse & Camps' },
    { id: 'électroménager', label: 'Électroménager & Gîtes' },
    { id: 'autos', label: 'Ventes d\'automobiles & Remorques' },
    { id: 'marchés', label: 'Marchés & Épiceries' },
    { id: 'propreté', label: 'Propreté & Déchets' },
  ],
  agriculture: [
    { id: 'élevage', label: 'Élevage & Zootechnie' },
    { id: 'plantation', label: 'Plantation & Cultures' },
    { id: 'traite', label: 'Traite & Abattement' },
    { id: 'transformation', label: 'Transformation & Séchage' },
    { id: 'fournitures', label: 'Fournitures agricoles' },
  ],
  industrie: [
    { id: 'caoutchouc', label: 'Caoutchouc & Matériaux plastiques' },
    { id: 'ciment', label: 'Ciment & Briquettes' },
    { id: 'melamin', label: 'Mélamin & Buffles' },
    { id: 'sables', label: 'Sables & Briqueterie' },
    { id: 'démolition', label: 'Démolition & Déstinage' },
  ],
  transport: [
    { id: 'camions', label: 'Camions & Fourgons' },
    { id: 'carburants', label: 'Carburants & Épandage' },
    { id: 'roulage', label: 'Rouage & Maintien' },
    { id: 'freins', label: 'Freins, Roulements & Suspensions' },
    { id: 'outillage', label: 'Outillage & Péages' },
  ],
  hôtelterie: [
    { id: 'hébergement', label: 'Hébergement & Ménages' },
    { id: 'lit', label: 'Lits, Tentures & Litier' },
    { id: 'ménage', label: 'Ménage & Serviettes' },
    { id: 'kitchen', label: 'Couverts & Kitchen' },
    { id: 'coiffeurs', label: 'Coiffeurs & Apprêts' },
  ],
  technologie: [
    { id: 'informatique', label: 'Informatique & Écrans' },
    { id: 'téléphone', label: 'Téléphones & Téléphones portables' },
    { id: 'réseau', label: 'Réseaux & Box' },
    { id: 'cloud', label: 'Cloud & Sauvegarde' },
    { id: 'assistance', label: 'Assistance & Maintenance' },
  ],
};

export function VendeurProducts() {
  const [sectorId, setSectorId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [description, setDescription] = useState('Plateforme de mise en relation entre clients, entreprises et professionnels.');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const subsectors = ALL_SECTORS.find((s) => s.id === sectorId)
    ? SUBBY_SECTOR[ALL_SECTORS.find((s) => s.id === sectorId)!.id]
    : [];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!sectorId) {
      setError('Veuillez choisir un secteur d\'activité.');
      return;
    }
    setError('');
    setSubmitted(true);
  }

  return (
    <div className="page card">
      <div className="page__head">
        <h1>Mes produits</h1>
        <p className="page__sub">
          Renseignez un secteur, une sous-catégorie et une description. Les sous-catégories
          s'affichent automatiquement en fonction du secteur choisi.
        </p>
      </div>

      <form className="grid-form" onSubmit={handleSubmit} noValidate>
        <div className="field-group">
          <span className="field-group__title">Secteur d'activité (§2)</span>
          <p className="field-group__note">Sélectionnez le secteur qui correspond le mieux à vos produits.</p>
          <div className="field-row">
            <div className="field">
              <label htmlFor="sector">Secteur d'activité</label>
              <select
                id="sector"
                value={sectorId}
                onChange={(e) => setSectorId(e.target.value)}
                className="input"
              >
                <option value="">Choisissez le secteur d'activité</option>
                {ALL_SECTORS.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="field-group">
          <span className="field-group__title">Sous-catégorie</span>
          <p className="field-group__note">
            Les sous-catégories sont affichées en fonction du secteur sélectionné.
          </p>
          <div className="field-row">
            <div className="field">
              <label htmlFor="subcategory">Sous-catégorie</label>
              <select
                id="subcategory"
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(e.target.value)}
                className="input"
                disabled={subsectors.length === 0}
              >
                <option value="">Sous-catégorie ({subsectors.length} disponibles)</option>
                {subsectors.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="field-group">
          <span className="field-group__title">Description du produit</span>
          <div className="field-row">
            <div className="field">
              <label htmlFor="description">Description</label>
              <textarea
                id="description"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="input"
              />
            </div>
          </div>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}
        {submitted && (
          <p className="form-ok" role="status">
            ✓ Secteur et sous-catégorie validés. Elles seront affichées dans votre profil.
          </p>
        )}

        <div className="form-actions">
          <button type="submit" className="btn btn--primary">
            Valider la publication
          </button>
        </div>
      </form>
    </div>
  );
}
