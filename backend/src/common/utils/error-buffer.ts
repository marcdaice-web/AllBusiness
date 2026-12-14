// Tampon mémoire des dernières erreurs serveur.
// Utilisé par l'endpoint de diagnostic administrateur pour comprendre un échec
// sans accéder aux journaux Render. Aucune donnée sensible (mot de passe, jeton)
// n'y est enregistrée : seulement code, message SQL et route.
export interface BufferedError {
  at: string;
  route: string;
  code: string | null;
  message: string;
  requestId?: string;
}

const MAX = 30;
const errors: BufferedError[] = [];

export function recordServerError(entry: BufferedError): void {
  errors.push(entry);
  if (errors.length > MAX) errors.splice(0, errors.length - MAX);
}

export function recentServerErrors(): BufferedError[] {
  return [...errors].reverse();
}
