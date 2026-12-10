// Photo de profil privée : chargement Bearer vers une URL d'objet locale (aucune URL publique, 17.5).
import { useEffect, useState } from 'react';
import { usersApi } from '../../api/endpoints';

/**
 * Renvoie l'URL locale de la photo quand elle existe (cl = référence fichier),
 * sinon null. Le rechargement suit automatiquement chaque changement de photo.
 */
export function useAvatarUrl(avatarRef: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!avatarRef) {
      setUrl(null);
      return;
    }
    let active = true;
    usersApi
      .avatarUrl()
      .then((u) => {
        if (active) setUrl(u);
      })
      .catch(() => {
        if (active) setUrl(null);
      });
    return () => {
      active = false;
    };
  }, [avatarRef]);

  return url;
}
