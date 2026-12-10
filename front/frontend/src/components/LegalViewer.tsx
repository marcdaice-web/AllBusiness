import { useEffect, useRef } from 'react';
import { LEGAL_DOCS, LEGAL_UPDATED, type LegalDocKey } from '../features/public/LegalPages';
import './legal-viewer.css';

type LegalDoc = LegalDocKey;

interface LegalViewerProps {
  open: boolean;
  doc: LegalDoc | null;
  onClose: () => void;
}

/** Fenêtre de lecture d'un document juridique ouvert depuis le formulaire.
 *
 * Comportement contracté pour l'ALL BUSINESS (02/11, confirmé le 03/11) :
 *  - le document est affiché DIRECTEMENT dans la fenêtre (composants React de
 *    `LegalPages.tsx`) : le clic ouvre l'immédiat — aucun iframe, aucune requête,
 *    aucune navigation, donc aucune latence perceptible ;
 *  - la fenêtre s'affiche au milieu de l'écran (centrée), texte entièrement lisible ;
 *  - UNIQUEMENT un bouton « X » bien visible en haut à droite : aucun « Retour » en
 *    pied de fenêtre ni à la fin du texte juridique ;
 *  - le « X » ramène directement à l'étape « Récapitulatif » du formulaire et TOUTE la
 *    saisie précédente est conservée ;
 *  - en mode sombre comme en mode clair, seule la page derrière reste visible.
 */
export function LegalViewer({ open, doc, onClose }: LegalViewerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const handleClose = () => {
    onClose();
  };

  const handleOverlay = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') onClose();
  };

  useEffect(() => {
    if (!open || !doc) return;
    // Lecture toujours en haut du document, immédiatement au clic.
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    panelRef.current?.focus();
  }, [open, doc]);

  if (!open || !doc) return null;

  const meta = LEGAL_DOCS[doc];
  const Content = meta.Content;

  return (
    <div
      className="legal-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={meta.title}
      ref={panelRef}
      onMouseDown={handleOverlay}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
    >
      <div className="legal-viewer__backdrop" aria-hidden="true" />
      <div className="legal-viewer__panel">
        <header className="legal-viewer__header">
          <div className="legal-viewer__head-row">
            <h2 className="legal-viewer__title">{meta.title}</h2>
            {/* Unique commande de la fenêtre : « X » en haut à droite → récapitulatif. */}
            <button
              type="button"
              className="legal-viewer__close"
              onClick={handleClose}
              aria-label="Fermer et revenir au récapitulatif"
              title="Fermer"
            >
              ×
            </button>
          </div>
          <span className="legal-viewer__subtitle">Document juridique — lecture hors du formulaire</span>
        </header>
        <div className="legal-viewer__body" ref={bodyRef}>
          {/* Rendu IMMÉDIAT : le même contenu que la page publique, sans iframe. */}
          <article className="legal-viewer__doc">
            <h1>{meta.title}</h1>
            <p className="public-doc__updated">Version en vigueur depuis : {LEGAL_UPDATED}</p>
            <p>{meta.intro}</p>
            <Content />
          </article>
        </div>
      </div>
    </div>
  );
}
