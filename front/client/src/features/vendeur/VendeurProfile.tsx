// Formulaire de profil du vendeur (§3, §4) — saisie de la localisation et des zones.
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

export function VendeurProfile() {
  const [country, setCountry] = useState('Congo-Brazzaville');
  const [city, setCity] = useState('');
  const [department, setDepartment] = useState('');
  const [quarter, setQuarter] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [zones, setZones] = useState<ZoneDraft[]>([
    { country: 'Congo-Brazzaville', city: 'Pointe-Noire', department: 'Lékoumou', quarter: 'Quartier 1', address: 'Quartier 1, Commune 1', note: 'Zone de démonstration' },
  ]);
  const [saved, setSaved] = useState<SavedZone[]>(zones);
  const [submitting, setSubmitting] = useState(false);
  const [ok, setOk] = useState(false);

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

  const mainLocation = saved[0] ?? null;

  return (
    <div className="page card">
      <div className="page__head">
        <h1>Mon profil vendeur</h1>
        <p className="page__sub">
          Renseignez votre identité et vos zones de vente. La localisation principale est
          <strong>distincte</strong> des zones de vente (§3, §4).
        </p>
      </div>

      <form className="grid-form" onSubmit={onSubmit} noValidate>
        <div className="field-row">
          <div className="field">
            <label htmlFor="accountName">Raison sociale ou nom du commerce</label>
            <input id="accountName" type="text" placeholder="Nom du commerce" defaultValue="ALL BUSINESS" />
          </div>
          <div className="field">
            <label htmlFor="siret">SIRET / numéro d'activité</label>
            <input id="siret" type="text" placeholder="123 456 789 012 001" />
          </div>
        </div>

        <div className="field-group">
          <span className="field-group__title">Localisation principale (§3)</span>
          <p className="field-group__note">
            Adresse administrative de l'entreprise. <strong>Différente</strong> des zones de vente.
          </p>

          <div className="field-row">
            <div className="field">
              <label htmlFor="country">Pays</label>
              <select
                id="country"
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
              <label htmlFor="city">Ville / localité</label>
              <select
                id="city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="input"
              >
                <option value="">Choisissez la ville</option>
                <option value="Pointe-Noire">Pointe-Noire</option>
                <option value="Brazzaville">Brazzaville</option>
                <option value="Dolisie">Dolisie</option>
                <option value="Nkayi">Nkayi</option>
                <option value="Impfondo">Impfondo</option>
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="department">Département / région</label>
              <select
                id="department"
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
              </select>
            </div>
            <div className="field">
              <label htmlFor="quarter">Quartier / commune</label>
              <select
                id="quarter"
                value={quarter}
                onChange={(e) => setQuarter(e.target.value)}
                className="input"
              >
                <option value="">Choisissez le quartier / commune</option>
                <option value="Quartier 1">Quartier 1</option>
                <option value="Quartier 2">Quartier 2</option>
                <option value="Quartier 3">Quartier 3</option>
                <option value="Quartier 4">Quartier 4</option>
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="address">Adresse complète (§3)</label>
              <textarea id="address" rows={2} placeholder="N° de bâtiment, rue, localité, code postal" value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="note">Repère ou précision complémentaire (§3)</label>
              <input id="note" type="text" placeholder="Accès, point de livraison, repère" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
        </div>

        <div className="field-group">
          <div className="field-group__row">
            <span className="field-group__title">Zones de vente et d'activité (§4)</span>
            <button type="button" className="btn btn--ghost" onClick={addZone}>
              + Ajouter une zone
            </button>
          </div>
          <p className="field-group__note">
            Sélectionnez <strong>pays → ville → département</strong> puis le quartier.
            Une zone réserve <strong>1 ville</strong> (§4).
          </p>

          {zones.map((z, i) => (
            <div key={i} className="zone-card">
              <div className="zone-card__head">
                <span className="zone-card__idx">{i + 1}</span>
                <span className="zone-card__loc">
                  {z.country} · {z.city}
                  {z.department ? ` · ${z.department}` : ''}
                  {z.quarter ? ` · ${z.quarter}` : ''}
                </span>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => removeZone(i)}
                  aria-label={`Supprimer la zone ${i + 1}`}
                >
                  ✕
                </button>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor={`zone-country-${i}`}>Pays</label>
                  <select
                    id={`zone-country-${i}`}
                    value={z.country}
                    onChange={(e) => updateZone(i, { country: e.target.value })}
                    className="input"
                  >
                    <option value="Congo-Brazzaville">Congo-Brazzaville</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor={`zone-city-${i}`}>Ville / localité</label>
                  <input
                    id={`zone-city-${i}`}
                    value={z.city}
                    onChange={(e) => updateZone(i, { city: e.target.value })}
                    className="input"
                  />
                </div>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor={`zone-dept-${i}`}>Département / région</label>
                  <input
                    id={`zone-dept-${i}`}
                    value={z.department}
                    onChange={(e) => updateZone(i, { department: e.target.value })}
                    className="input"
                  />
                </div>
                <div className="field">
                  <label htmlFor={`zone-quarter-${i}`}>Quartier / commune</label>
                  <input
                    id={`zone-quarter-${i}`}
                    value={z.quarter}
                    onChange={(e) => updateZone(i, { quarter: e.target.value })}
                    className="input"
                  />
                </div>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor={`zone-address-${i}`}>Adresse de la zone (§4)</label>
                  <input
                    id={`zone-address-${i}`}
                    value={z.address}
                    onChange={(e) => updateZone(i, { address: e.target.value })}
                    className="input"
                  />
                </div>
                <div className="field">
                  <label htmlFor={`zone-note-${i}`}>Note</label>
                  <input
                    id={`zone-note-${i}`}
                    value={z.note}
                    onChange={(e) => updateZone(i, { note: e.target.value })}
                    className="input"
                  />
                </div>
              </div>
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
          <button type="submit" className="btn btn--primary" disabled={submitting}>
            {submitting ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          {ok && <span className="form-ok">✓ Enregistré</span>}
        </div>
      </form>

      <div className="page__foot">
        <Link to="/" className="btn btn--ghost">
          ← Retour à l'accueil
        </Link>
      </div>
    </div>
  );
}
