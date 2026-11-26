// Profil du vendeur (5.1) : identité, informations commerciales, photo.
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { usersApi } from '../../api/endpoints';

export function VendeurProfile() {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [addr, setAddr] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError('');
    setInfo('');
    try {
      await usersApi.updateMe({
        firstName: name.trim().split(' ')[0],
        lastName: name.trim().split(' ').slice(1).join(' ') || undefined,
        businessName: company.trim() || undefined,
        phone: phone.trim() || undefined,
      });
      setInfo('Profil enregistré avec succès.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page card">
      <div className="page__head">
        <h1>Mon profil vendeur</h1>
        <p className="page__sub">Informations d'identification et commerciales.</p>
      </div>

      <section className="card">
        <div className="field-group">
          <div className="field-group__title">Identité</div>
          <div className="field-group__row">
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nom complet"
            />
            <input
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="E-mail professionnel"
            />
          </div>
          <div className="field-group__row">
            <input
              className="input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Téléphone"
            />
          </div>
        </div>
      </section>

      <section className="card">
        <div className="field-group">
          <div className="field-group__title">Informations commerciales</div>
          <div className="field-group__row">
            <input
              className="input"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Raison sociale"
            />
            <input
              className="input"
              value={addr}
              onChange={(e) => setAddr(e.target.value)}
              placeholder="Adresse"
            />
          </div>
          <div className="field-group__row">
            <input
              className="input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="SIRET"
            />
          </div>
        </div>
      </section>

      <section className="card">
        <div className="field-group">
          <div className="field-group__title">Photo de profil</div>
          <div className="field-group__row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--c-surface-muted)', display: 'grid', placeItems: 'center', fontSize: '1.6rem', fontWeight: 800, color: 'var(--c-text-muted)' }}>
                
              </div>
              <button type="button" className="btn btn--secondary btn--sm">Changer la photo</button>
            </div>
          </div>
        </div>
      </section>

      {error ? <div className="alert alert--error">{error}</div> : null}
      {info ? <div className="alert alert--success">{info}</div> : null}
      <section className="card">
        <div className="field-group">
          <div className="field-group__row">
            <button type="submit" className="btn btn--primary" disabled={saving} onClick={save}>
              {saving ? 'Enregistrement...' : 'Enregistrer les modifications'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
