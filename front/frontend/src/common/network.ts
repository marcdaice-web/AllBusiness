// Petit utilitaire réseau léger pour le démarrage local.
// Utilisé uniquement pour logger l'adresse LAN lorsqu'on est sur localhost,
// sans bloquer ni changer le comportement de l'app.

export function getLocalIpv4(): Promise<string | null> {
  if (typeof window === 'undefined' || !('networkInterfaces' in window)) {
    return Promise.resolve(null);
  }
  // Sur les environnements qui exposent networkInterfaces côté client
  // (rare), on pourrait l'utiliser directement. Ici on délègue au serveur
  // Vite qui connaît la bonne adresse d'écoute.
  return Promise.resolve(null);
}
