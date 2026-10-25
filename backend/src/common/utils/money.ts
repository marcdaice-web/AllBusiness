/**
 * Arithmétique monétaire ENTIÈRE en FCFA (§3.3) : aucun nombre flottant
 * n'est utilisé pour calculer un montant financier.
 */

/** Montant entier valide (FCFA, strictement positif). */
export function assertAmount(value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Montant invalide (attendu: entier strictement positif): ${String(value)}`);
  }
}

/** Commission = floor(montant × points-de-base / 10 000). 500 bp = 5,00 %. */
export function computeCommissionBp(amount: number, rateBp: number): number {
  assertAmount(amount);
  if (!Number.isSafeInteger(rateBp) || rateBp < 0 || rateBp > 10000) {
    throw new Error(`Taux de commission invalide: ${rateBp}`);
  }
  return Math.floor((amount * rateBp) / 10000);
}

/** Part prestataire d'un montant encaissé. */
export function computeProviderNet(amount: number, rateBp: number): number {
  return amount - computeCommissionBp(amount, rateBp);
}

/** Pourcentage → points de base entiers (5 → 500 ; 5.5 → 550). */
export function pctToBp(pct: number): number {
  return Math.round(pct * 100);
}

/** Formate un montant entier : 100000 → "100 000 FCFA". */
export function formatFcfa(amount: number): string {
  return `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
}
