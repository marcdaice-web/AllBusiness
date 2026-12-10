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

/** Applique la préférence : data-theme pilote les variables CSS globales,
 *  data-cp-theme les espaces qui embarquent leurs propres variables (agent, client).
 *  Les deux attributs restent ainsi toujours synchronisés. */
export function applyTheme(choice: ThemeChoice): void {
  if (typeof document === 'undefined') return;
  const resolved = choice === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : choice;
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-cp-theme', resolved);
}

/** Change de préférence : application immédiate, sauvegarde et diffusion aux
 *  mises en page montées (elles se resynchronisent via l'évènement). */
export function storeTheme(choice: ThemeChoice): void {
  localStorage.setItem(KEY, choice);
  applyTheme(choice);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cp-theme-changed', { detail: choice }));
  }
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
