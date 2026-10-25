// Normalisation snake_case → camelCase des renvois SQL (convention §18 : l'API parle camelCase).
// Récursif : tableaux (listes) et objets imbriqués traités ; Date/null/passés tels quels.
export interface UnknownRecord {
  [key: string]: unknown;
}

export function toCamelKey(key: string): string {
  return key
    .toLowerCase()
    .replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

export function toCamel<T = UnknownRecord>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => toCamel(item)) as unknown as T;
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;
  const out: UnknownRecord = {};
  for (const [key, val] of Object.entries(value as UnknownRecord)) {
    out[toCamelKey(key)] = toCamel(val);
  }
  return out as unknown as T;
}
