// Sélecteurs dépendants (pays → ville → département) pour le profil vendeur (§3, §4).
import { useMemo } from 'react';

type SelectorProps = {
  id: string;
  value: string;
  onChange: (v: string) => void;
  country: string;
  placeholder?: string;
};

const COUNTRIES = [
  { value: 'Congo-Brazzaville', label: 'Congo-Brazzaville' },
  { value: "Côte d'Ivoire", label: "Côte d'Ivoire" },
  { value: 'Sénégal', label: 'Sénégal' },
];

function citiesFor(country: string): string[] {
  const map: Record<string, string[]> = {
    'Congo-Brazzaville': ['Pointe-Noire', 'Brazzaville', 'Dolisie', 'Kinkala', 'Owando', 'Impfondo', 'Omboloba', 'Mossendjo', 'Sadio', 'Nkayi', 'Seke-BITHUB'],
    "Côte d'Ivoire": ['Abidjan', 'Yamoussoukro', 'San-Pédro', 'Bouaké', 'Gbagoué', 'Daloa', 'Man'],
    Sénégal: ['Dakar', 'Thiès', 'Saint-Louis', 'Ziguinchor', 'Kédougou', 'Matam', 'Tambacounda'],
  };
  return map[country] ?? [];
}

function departmentsFor(country: string): string[] {
  const map: Record<string, string[]> = {
    'Congo-Brazzaville': ['Lékoumou', 'Plateaux', 'Cuvette', 'Bouenza', 'Pool', 'Sangha', 'Likouala', 'Brazzaville (sous-région)', 'Pointe-Noire (sous-région)'],
    "Côte d'Ivoire": ["La région des plantations", 'La région du Sud', 'La région du Centre', 'La région de l\'Ouest', 'La région du Nord', 'La région de l\'Est'],
    Sénégal: ['Dakar (région)', 'Thiès (région)', 'Saint-Louis (région)', 'Ziguinchor (région)', 'Kédougou (région)', 'Matam (région)', 'Tambacounda (région)'],
  };
  return map[country] ?? [];
}

export function CountrySelector({ id, value, onChange }: SelectorProps) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="input">
      {COUNTRIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
    </select>
  );
}

export function CitySelector({ id, value, onChange, country }: SelectorProps) {
  const cities = useMemo(() => citiesFor(country), [country]);
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="input">
      <option value="">Choisissez la ville</option>
      {cities.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}

export function DepartmentSelector({ id, value, onChange, country }: SelectorProps) {
  const departments = useMemo(() => departmentsFor(country), [country]);
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="input">
      <option value="">Choisissez le département / région</option>
      {departments.map((d) => <option key={d} value={d}>{d}</option>)}
    </select>
  );
}
