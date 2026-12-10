// Champs de formulaire du vendeur (5.1) : identité, commercial, zones.
import { useState } from 'react';

export function VendeurFields() {
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [addr, setAddr] = useState('');
  const [saving, setSaving] = useState(false);

  const next = () => setStep((s) => Math.min(s + 1, 3));
  const prev = () => setStep((s) => Math.max(s - 1, 1));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setSaving(true);
    setTimeout(() => setSaving(false), 800);
  };

  return (
    <div className="page card">
      <div className="page__head">
        <h1>Informations du vendeur</h1>
        <p className="page__sub">Compltez votre fiche commerciale.</p>
      </div>

      <div className="steps" style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {['Identité', 'Commercial', 'Contact'].map((l, i) => (
          <div
            key={l}
            className={`step ${i + 1 === step ? 'step--on' : ''}`}
            onClick={() => setStep(i + 1)}
          >
            {i + 1}. {l}
          </div>
        ))}
      </div>

      <form onSubmit={submit}>
        {step === 1 && (
          <div className="field-group">
            <div className="field-group__title">Identité</div>
            <div className="field-group__row">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom complet" />
              <input className="input" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Raison sociale" />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="field-group">
            <div className="field-group__title">Informations commerciales</div>
            <div className="field-group__row">
              <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Téléphone" />
              <input className="input" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Adresse" />
            </div>
            <div className="field-group__row">
              <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="SIRET" />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="field-group">
            <div className="field-group__title">Coordonnées</div>
            <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail professionnel" />
            <div className="field-group__row">
              <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Téléphone" />
            </div>
            <div className="field-group__row" style={{ flexWrap: 'wrap', gap: 12 }}>
              <input
                className="input"
                style={{ flex: 1 }}
                value={addr}
                onChange={(e) => setAddr(e.target.value)}
                placeholder="Adresse"
              />
            </div>
          </div>
        )}

        <div className="form-actions">
          {step > 1 ? <button type="button" className="btn btn--secondary" onClick={prev}>Retour</button> : null}
          <button type="button" className="btn btn--secondary" onClick={() => setStep((s) => Math.min(s + 1, 3))}>
            {step === 3 ? 'Suivant' : 'Suivant'}
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  );
}
