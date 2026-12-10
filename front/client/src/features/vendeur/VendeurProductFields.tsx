// Sélecteurs secteur / sous-catégorie pour la publication de produits.
import { useMemo } from 'react';

type Sector = { id: string; label: string };
type Subcategory = { id: string; label: string };

export function SectorSelector({
  id,
  value,
  onChange,
  sectors,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  sectors: Sector[];
}) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="input">
      <option value="">Choisissez le secteur d'activité</option>
      {sectors.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
    </select>
  );
}

export function SubcategorySelector({
  id,
  value,
  onChange,
  subs,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  subs: Subcategory[];
}) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="input">
      <option value="">Sous-catégorie ({subs.length} disponibles)</option>
      {subs.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
    </select>
  );
}
