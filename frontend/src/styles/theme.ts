// Thème clair / sombre ( Paramètres) -- appliqué immdiatement, persist localement
// puis sauvegard ct compte (PATCH /users/me { theme }) pour suivre l'utilisateur.
export type ThemeChoice = 'light' | 'dark' | 'system';

const KEY = 'ab_theme';

export function getStoredTheme(): ThemeChoice {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
}

function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Applique la prfrence : l'attribut data-theme pilote les variables CSS.
 *  On retarde l\'application tant que le DOM est indispo pour éviter les crashs SSR/transition. */
export function applyTheme(choice: ThemeChoice): void {
  if (typeof document === 'undefined') return;
  const resolved = choice === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : choice;
  document.documentElement.setAttribute('data-theme', resolved);
}

/** Change de prfrence : application immédiate + sauvegarde du choix. */
export function storeTheme(choice: ThemeChoice): void {
  localStorage.setItem(KEY, choice);
  applyTheme(choice);
}

// Initialisation ds le chargement : vite le flash du thème clair par défaut.
if (typeof document !== 'undefined') {
  applyTheme(getStoredTheme());

  //  Système  : suit le système en direct tant que l'utilisateur n'a rien forc.
  if (typeof window.matchMedia === 'function') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (getStoredTheme() === 'system') applyTheme('system');
    });
  }
}
