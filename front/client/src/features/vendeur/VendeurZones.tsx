// Gestion des zones de vente du vendeur (§4) — plusieurs zones, une localisation principale.
import { useState } from 'react';
import { Link } from 'react-router-dom';

type ZoneDraft = {
  country: string;
  city: string;
  department: string;
  quarter: string;
  address: string;
  note: string;
};

type SavedZone = {
  country: string;
  city: string;
  department: string;
  quarter: string;
  address: string;
  note: string;
};

export function VendeurZones() {
  const [zones, setZones] = useState<ZoneDraft[]>([
    { country: 'Congo-Brazzaville', city: 'Pointe-Noire', department: 'Lékoumou', quarter: 'Quartier 1', address: 'Quartier 1, Commune 1', note: 'Zone de démonstration' },
  ]);
  const [saved, setSaved] = useState<SavedZone[]>(zones);
  const [country, setCountry] = useState('Congo-Brazzaville');
  const [city, setCity] = useState('');
  const [department, setDepartment] = useState('');
  const [quarter, setQuarter] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ok, setOk] = useState(false);

  const mainLocation = saved[0] ?? null;

  const addZone = () => {
    if (!city.trim() || !department.trim()) return;
    setZones((z) => [
      ...z,
      { country, city: city.trim(), department: department.trim(), quarter: quarter.trim(), address: address.trim(), note: note.trim() },
    ]);
    setCity('');
    setDepartment('');
    setQuarter('');
    setAddress('');
    setNote('');
  };

  const removeZone = (index: number) => {
    setZones((z) => z.filter((_, i) => i !== index));
    setSaved((s) => s.filter((_, i) => i !== index));
  };

  const updateZone = (index: number, patch: Partial<ZoneDraft>) => {
    setZones((z) => z.map((z, i) => (i === index ? { ...z, ...patch } : z)));
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      setSaved([...zones]);
      setOk(true);
      setTimeout(() => setOk(false), 2500);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page card">
      <div className="page__head">
        <h1>Zones de vente</h1>
        <p className="page__sub">
          Ajouter plusieurs zones géographiques qui dépendent de la localisation principale
          (§3). Chaque zone représente <strong>1 ville</strong> (§4).
        </p>
      </div>

      <form className="grid-form" onSubmit={onSubmit} noValidate>
        <div className="field-group">
          <span className="field-group__title">Nouvelle zone de vente (§4)</span>
          <p className="field-group__note">
            Pays → Ville → Département → Quartier. Renseignez au moins la ville et le département.
          </p>

          <div className="field-row">
            <div className="field">
              <label htmlFor="zone-country">Pays</label>
              <select
                id="zone-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="input"
              >
                <option value="Congo-Brazzaville">Congo-Brazzaville</option>
                <option value="Côte d'Ivoire">Côte d'Ivoire</option>
                <option value="Sénégal">Sénégal</option>
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="zone-city">Ville / localité</label>
              <select
                id="zone-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="input"
              >
                <option value="">Choisissez la ville</option>
                <option value="Pointe-Noire">Pointe-Noire</option>
                <option value="Brazzaville">Brazzaville</option>
                <option value="Dolisie">Dolisie</option>
                <option value="Nkayi">Nkayi</option>
                <option value="Ouesso">Ouesso</option>
                <option value="Impfondo">Impfondo</option>
                <option value="Oyo">Oyo</option>
                <option value="Sibiti">Sibiti</option>
                <option value="Madingou">Madingou</option>
                <option value="Ouadda">Ouadda</option>
                <option value="Abidjan">Abidjan</option>
                <option value="Dakar">Dakar</option>
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="zone-dept">Département / région</label>
              <select
                id="zone-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="input"
              >
                <option value="">Choisissez le département / région</option>
                <option value="Lékoumou">Lékoumou</option>
                <option value="Plateaux">Plateaux</option>
                <option value="Cuvette">Cuvette</option>
                <option value="Bouenza">Bouenza</option>
                <option value="Pool">Pool</option>
                <option value="Sangha">Sangha</option>
                <option value="Likouala">Likouala</option>
                <option value="Brazzaville (sous-région)">Brazzaville (sous-région)</option>
                <option value="Pointe-Noire (sous-région)">Pointe-Noire (sous-région)</option>
                <option value="Région des plantations">Région des plantations</option>
                <option value="Région du Sud">Région du Sud</option>
                <option value="Région du Centre">Région du Centre</option>
                <option value="Région de l'Ouest">Région de l'Ouest</option>
                <option value="Région du Nord">Région du Nord</option>
                <option value="Région de l'Est">Région de l'Est</option>
                <option value="Dakar (région)">Dakar (région)</option>
                <option value="Thiès (région)">Thiès (région)</option>
                <option value="Saint-Louis (région)">Saint-Louis (région)</option>
                <option value="Ziguinchor (région)">Ziguinchor (région)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="zone-quarter">Quartier / commune</label>
              <select
                id="zone-quarter"
                value={quarter}
                onChange={(e) => setQuarter(e.target.value)}
                className="input"
              >
                <option value="">Choisissez le quartier / commune</option>
                <option value="Quartier 1">Quartier 1</option>
                <option value="Quartier 2">Quartier 2</option>
                <option value="Quartier 3">Quartier 3</option>
                <option value="Quartier 4">Quartier 4</option>
                <option value="Quartier 5">Quartier 5</option>
                <option value="Commune 1">Commune 1</option>
                <option value="Commune 2">Commune 2</option>
                <option value="Commune 3">Commune 3</option>
                <option value="Commune 4">Commune 4</option>
                <option value="Commune 5">Commune 5</option>
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="zone-address">Adresse de la zone (§4)</label>
              <input
                id="zone-address"
                type="text"
                placeholder="N° de bâtiment, rue, localité"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="input"
              />
            </div>
            <div className="field">
              <label htmlFor="zone-note">Note / repère (§4)</label>
              <input
                id="zone-note"
                type="text"
                placeholder="Point de livraison, accès"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="input"
              />
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting ? 'Enregistrement…' : 'Ajouter'}
            </button>
          </div>
        </div>

        {ok && <p className="form-ok" role="status">✓ Zone(s) enregistrée(s) dans le profil.</p>}

        <div className="field-group">
          <span className="field-group__title">Zones enregistrées</span>
          <p className="field-group__note">
            La <span className="strong">localisation principale</span> est la 1ʳᵉ zone.
            Chaque zone supplémentaire peut être supprimée (✕).
          </p>

          {zones.map((z, i) => (
            <div key={i} className="zone-card">
              <div className="zone-card__head">
                <span className="zone-card__idx">{i === 0 ? '01' : String(i + 1).padStart(2, '0')}</span>
                <span className="zone-card__loc">
                  {z.country} · {z.city}
                  {z.department ? ` · ${z.department}` : ''}
                  {z.quarter ? ` · ${z.quarter}` : ''}
                </span>
                {i === 0 ? (
                  <span className="zone-card__badge">Localisation principale</span>
                ) : (
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => removeZone(i)}
                    aria-label={`Supprimer la zone ${i + 1}`}
                  >
                    ✕
                  </button>
                )}
              </div>
              <p className="zone-card__detail">
                {z.address || 'Adresse de la zone non renseignée'}
                {z.note ? ` — ${z.note}` : ''}
              </p>
            </div>
          ))}

          {mainLocation && (
            <div className="zone-card zone-card--main">
              <div className="zone-card__head">
                <span className="zone-card__badge">Localisation principale</span>
                <strong>{mainLocation.country} · {mainLocation.city}</strong>
              </div>
              <p className="zone-card__detail">
                {mainLocation.address || 'Adresse non renseignée'}
                {mainLocation.note ? ` — ${mainLocation.note}` : ''}
              </p>
            </div>
          )}
        </div>

        <div className="form-actions">
          <Link to="/vendeur" className="btn btn--ghost">
            ← Retour
          </Link>
        </div>
      </form>
    </div>
  );
}
