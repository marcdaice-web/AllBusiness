// Validations de dates partagées par les demandes et les missions.
// Les dates sont au format `YYYY-MM-DD` : la comparaison lexicographique est
// fiable et évite les décalages de fuseau horaire. Les dossiers historiques
// restent lisibles : la règle « date future » ne s'applique qu'aux valeurs
// réellement nouvelles ou modifiées.
import { AppError } from '../errors/app-error.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Date du jour au format attendu par les champs `date` (heure locale). */
export function todayInputDate(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Normalise une valeur de date (Date MySQL ou chaîne) en `YYYY-MM-DD`. */
export function normalizeInputDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const pad = (part: number) => String(part).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  const text = String(value).slice(0, 10);
  return ISO_DATE.test(text) ? text : null;
}

interface DateRangeOptions {
  /** Libellé utilisé dans les messages d'erreur (demande, mission…). */
  label?: string;
  /** La date de début est nouvelle ou modifiée : elle doit être future. */
  checkStartFuture?: boolean;
  /** La date de fin est nouvelle ou modifiée : elle doit être future. */
  checkEndFuture?: boolean;
  /** La cohérence fin > début doit être contrôlée. */
  checkOrder?: boolean;
}

/**
 * Valide un intervalle de dates avec des messages explicites.
 * - fin strictement postérieure au début ;
 * - dates non passées pour les nouvelles valeurs ;
 * - les valeurs historiques inchangées ne sont jamais rejetées.
 */
export function assertDateRange(
  startValue: unknown,
  endValue: unknown,
  options: DateRangeOptions = {},
): void {
  const {
    label = 'demande',
    checkStartFuture = true,
    checkEndFuture = true,
    checkOrder = true,
  } = options;

  const start = normalizeInputDate(startValue);
  const end = normalizeInputDate(endValue);
  if (startValue !== null && startValue !== undefined && startValue !== '' && !start) {
    throw AppError.validation(`La date de début de la ${label} est invalide (format attendu : AAAA-MM-JJ)`);
  }
  if (endValue !== null && endValue !== undefined && endValue !== '' && !end) {
    throw AppError.validation(`La date de fin de la ${label} est invalide (format attendu : AAAA-MM-JJ)`);
  }

  if (checkOrder && start && end && end <= start) {
    throw AppError.validation(
      `La date de fin doit être strictement postérieure à la date de début de la ${label}`,
    );
  }

  const today = todayInputDate();
  if (checkStartFuture && start && start < today) {
    throw AppError.validation(
      `La date de début de la ${label} doit être aujourd'hui ou une date future`,
    );
  }
  if (checkEndFuture && end && end < today) {
    throw AppError.validation(
      `La date de fin de la ${label} doit être aujourd'hui ou une date future`,
    );
  }
}
