// Zones de vente d'un vendeur (5.1) : liste, ajout, modification, suppression.
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../components/ui';

interface Zone { id: string; name: string; region: string; isMain: boolean }

const STORAGE_KEY = 'ab_vendeur_zones';

function loadZones(): Zone[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as Zone[];
    }
  } catch {
    /* ignore */
  }
  return [
    { id: 'z1', name: 'Zone A', region: 'Brazzaville', isMain: true },
    { id: 'z2', name: 'Zone B', region: 'Pointe-Noire', isMain: false },
  ];
}

export function VendeurZones() {
  const [zones, setZones] = useState<Zone[]>(() => loadZones());
  const [name, setName] = useState('');
  const [region, setRegion] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRegion, setEditRegion] = useState('');

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(zones)); } catch { /* ignore */ }
  }, [zones]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setZones((prev) => [
      ...prev,
      { id: `z${Date.now()}`, name: name.trim(), region: region.trim(), isMain: prev.length === 0 },
    ]);
    setName('');
    setRegion('');
    setShowForm(false);
  };

  const remove = (id: string) => {
    if (!window.confirm('Retirer cette zone de vente ?')) return;
    setZones((prev) => {
      const next = prev.filter((z) => z.id !== id);
      if (next.length > 0 && !next.some((z) => z.isMain)) next[0].isMain = true;
      return next;
    });
  };

  const startEdit = (z: Zone) => {
    setEditingId(z.id);
    setEditName(z.name);
    setEditRegion(z.region);
  };

  const saveEdit = (id: string) => {
    if (!editName.trim()) return;
    setZones((prev) => prev.map((z) => (z.id === id ? { ...z, name: editName.trim(), region: editRegion.trim() } : z)));
    setEditingId(null);
  };

  const setMain = (id: string) => {
    setZones((prev) => prev.map((z) => ({ ...z, isMain: z.id === id })));
  };

  return (
    <div className="page card">
      <div className="page__head">
        <h1>Zones de vente</h1>
        <p className="page__sub">Définissez les lieux où vos clients et livraisons vous trouvent.</p>
      </div>

      <section className="card">
        <div className="field-group">
          <div className="field-group__title">Ajouter une zone</div>
          {showForm ? (
            <form onSubmit={add}>
              <div className="field-group__row">
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom de la zone" />
                <input className="input" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Région / ville" />
              </div>
              <div className="form-actions">
                <button type="submit" className="btn btn--primary">Ajouter</button>
                <button type="button" className="btn btn--secondary" onClick={() => setShowForm(false)}>Annuler</button>
              </div>
            </form>
          ) : (
            <button type="button" className="btn btn--secondary" onClick={() => setShowForm(true)}>
              + Ajouter une zone
            </button>
          )}
        </div>
      </section>

      <section className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Zone</th>
                <th>Région</th>
                <th>Statut</th>
                <th className="table-actions-head">Actions</th>
              </tr>
            </thead>
            <tbody>
              {zones.length === 0 ? (
                <tr><td colSpan={4} className="card-note">Aucune zone — ajoutez-en une ci-dessus.</td></tr>
              ) : zones.map((z) => (
                <tr key={z.id}>
                  <td data-label="Zone" style={{ fontWeight: 700 }}>
                    {editingId === z.id ? (
                      <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} />
                    ) : z.name}
                  </td>
                  <td data-label="Région">
                    {editingId === z.id ? (
                      <input className="input" value={editRegion} onChange={(e) => setEditRegion(e.target.value)} />
                    ) : z.region || '—'}
                  </td>
                  <td data-label="Statut">
                    <Badge status={z.isMain ? 'success' : 'neutral'} label={z.isMain ? 'Principal' : 'Secondaire'} />
                  </td>
                  <td className="table-actions" data-label="Actions">
                    {editingId === z.id ? (
                      <>
                        <button type="button" className="btn btn--primary btn--sm" onClick={() => saveEdit(z.id)}>Enregistrer</button>
                        <button type="button" className="btn btn--secondary btn--sm" onClick={() => setEditingId(null)}>Annuler</button>
                      </>
                    ) : (
                      <>
                        {!z.isMain ? (
                          <button type="button" className="btn btn--secondary btn--sm" onClick={() => setMain(z.id)}>Définir principale</button>
                        ) : null}
                        <button type="button" className="btn btn--secondary btn--sm" onClick={() => startEdit(z)}>Modifier</button>
                        <button type="button" className="btn btn--danger btn--sm" onClick={() => remove(z.id)}>Retirer</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
