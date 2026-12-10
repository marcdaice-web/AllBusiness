// Dossiers déjà consultés par l'agent — stockés sur son poste pour que les
// compteurs de notification (Demandes reçues, Vérification KYC) disparaissent
// dès l'ouverture du dossier. Aucune donnée métier n'est modifiée : le statut
// reste celui décidé par les actions de traitement.
const REQUESTS_KEY = 'ab_aca_seen_requests';
const KYC_KEY = 'ab_aca_seen_kyc';
const MAX_ENTRIES = 400;

function read(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function add(key: string, publicId: string): void {
  if (!publicId) return;
  const current = read(key);
  if (current.includes(publicId)) return;
  const next = [publicId, ...current].slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    /* stockage indisponible : le compteur reste basé sur le statut */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ab-dossiers-seen', { detail: { publicId } }));
  }
}

export function seenRequestIds(): string[] {
  return read(REQUESTS_KEY);
}

export function seenKycIds(): string[] {
  return read(KYC_KEY);
}

/** À appeler à l'ouverture d'une demande : le badge associé disparaît. */
export function markRequestSeen(publicId: string): void {
  add(REQUESTS_KEY, publicId);
}

/** À appeler à l'ouverture d'un dossier KYC : le badge associé disparaît. */
export function markKycSeen(publicId: string): void {
  add(KYC_KEY, publicId);
}
