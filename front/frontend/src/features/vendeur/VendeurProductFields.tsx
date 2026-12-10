// Formulaire de création/modification d'un produit pour le vendeur (5.1).
import { useState } from 'react';

export function VendeurProductFields() {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !price.trim()) return;
    setSaving(true);
    setTimeout(() => setSaving(false), 800);
  };

  return (
    <div className="page card">
      <div className="page__head">
        <h1>Nouveau produit</h1>
        <p className="page__sub">Dcrivez votre article pour les clients.</p>
      </div>

      <form onSubmit={submit}>
        <div className="field-group">
          <div className="field-group__title">éléments du produit</div>
          <div className="field-group__row">
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nom du produit"
            />
            <input
              className="input"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="Prix (FCFA)"
            />
          </div>
          <textarea
            className="input"
            rows={4}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Description, conditionnement, zone de livraison, horaires..."
          />
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Publication...' : 'Déposer'}
          </button>
          <button type="button" className="btn btn--ghost">Annuler</button>
        </div>
      </form>
    </div>
  );
}
