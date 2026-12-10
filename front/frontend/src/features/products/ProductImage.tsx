// Visuel produit robuste : si l'image du vendeur est absente ou introuvable,
// on affiche un repli neutre au lieu d'une icône d'image cassée.
import { useState } from 'react';
import { resolveApiUrl } from '../../api/client';

const FALLBACK = '/img/produits/placeholder.svg';

export function ProductImage({
  src,
  alt,
  className,
}: {
  src?: string | null;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const resolved = resolveApiUrl(src) ?? FALLBACK;
  return (
    <img
      src={failed ? FALLBACK : resolved}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
