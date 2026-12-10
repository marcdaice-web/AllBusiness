// Préférences d'affichage du compte — densité, animations et contraste.
// Appliquées immédiatement sur <html> via des attributs data-*, conservées sur
// l'appareil et proposées dans les paramètres du compte.

export type Density = 'compact' | 'comfortable' | 'spacious';
export type MotionChoice = 'full' | 'reduced';
export type ContrastChoice = 'normal' | 'high';

export type DisplayPreferences = {
  density: Density;
  motion: MotionChoice;
  contrast: ContrastChoice;
};

const DENSITY_KEY = 'ab_density';
const MOTION_KEY = 'ab_motion';
const CONTRAST_KEY = 'ab_contrast';

export const DEFAULT_PREFERENCES: DisplayPreferences = {
  density: 'comfortable',
  motion: 'full',
  contrast: 'normal',
};

const read = (key: string, allowed: string[], fallback: string): string => {
  const value = localStorage.getItem(key);
  return value && allowed.includes(value) ? value : fallback;
};

export function getDensity(): Density {
  return read(DENSITY_KEY, ['compact', 'comfortable', 'spacious'], 'comfortable') as Density;
}

export function getMotion(): MotionChoice {
  return read(MOTION_KEY, ['full', 'reduced'], 'full') as MotionChoice;
}

export function getContrast(): ContrastChoice {
  return read(CONTRAST_KEY, ['normal', 'high'], 'normal') as ContrastChoice;
}

export function getDisplayPreferences(): DisplayPreferences {
  return { density: getDensity(), motion: getMotion(), contrast: getContrast() };
}

/** Applique les préférences sur la racine du document (aucun rechargement). */
export function applyDisplayPreferences(prefs: DisplayPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-density', prefs.density);
  root.setAttribute('data-motion', prefs.motion);
  root.setAttribute('data-contrast', prefs.contrast);
}

/** Enregistre les préférences, les applique et prévient les composants montés. */
export function storeDisplayPreferences(prefs: DisplayPreferences): void {
  localStorage.setItem(DENSITY_KEY, prefs.density);
  localStorage.setItem(MOTION_KEY, prefs.motion);
  localStorage.setItem(CONTRAST_KEY, prefs.contrast);
  applyDisplayPreferences(prefs);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cp-prefs-changed', { detail: prefs }));
  }
}

// Application au chargement : évite tout retour visuel à la densité par défaut.
if (typeof document !== 'undefined') {
  applyDisplayPreferences(getDisplayPreferences());
}
