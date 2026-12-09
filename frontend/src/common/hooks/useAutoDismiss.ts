import { useEffect } from 'react';

/**
 * Les messages affichés sous le titre d'une fonctionnalité (confirmation,
 * information ou erreur) disparaissent d'eux-mêmes après deux secondes.
 * Le minuteur est réarmé à chaque nouveau message.
 */
export function useAutoDismiss(
  message: string,
  reset: (value: string) => void,
  delay = 2000,
): void {
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => reset(''), delay);
    return () => window.clearTimeout(timer);
  }, [message, reset, delay]);
}
