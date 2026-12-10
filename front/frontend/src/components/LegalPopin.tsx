// Pop-in juridique hors-formulaire (31/10) -- affichage depuis le récapitulatif.
// Contenu charg depuis les routes publiques existantes (/conditions,
// /confidentialite, /mentions-legales) via iframe de la plateforme MÊME
// (MÊME domaine, pas de third-party iframe).
import { useEffect, useRef, useState } from 'react';

export type LegalDoc = 'conditions' | 'confidentialite' | 'mentions-legales';

interface LegalViewerProps {
  doc: LegalDoc;
  onClose: () => void;
  returnLabelEn?: string;
}

const DOC_TITLES: Record<LegalDoc, string> = {
  conditions: 'Conditions d\u0027utilisation',
  confidentialite: 'Politique de confidentialité',
  'mentions-legales': 'Mentions légales',
};

export function LegalViewer({ doc, onClose, returnLabelEn }: LegalViewerProps) {
  returnLabelEn ??= 'Back to summary';
  const panelRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // S'assurer que le focus revient au bouton de retour de la fenêtre après fermeture.
    const restore = () => { if (panelRef.current) panelRef.current.focus(); };
    window.addEventListener('focus', restore);
    return () => {
      window.removeEventListener('focus', restore);
    };
  }, []);

  useEffect(() => {
    setLoading(true);
    setReady(false);
    const t = setTimeout(() => {
      setLoading(false);
      setReady(true);
    }, 120);
    return () => clearTimeout(t);
  }, [doc]);

  useEffect(() => {
    if (!ready) return;
    panelRef.current?.focus();
  }, [ready]);

  // N'affiche rien en attendant que le contenu soit prêt (chargement iframe rapide).
  if (!ready) return null;

  return (
    <div
      className="legal-popin modal__backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={DOC_TITLES[doc]}
    >
      <div className="legal-popin__panel" ref={panelRef} tabIndex={-1}>
        <header className="legal-popin__head">
          <h2 className="legal-popin__title">{DOC_TITLES[doc]}</h2>
          <button
            type="button"
            className="legal-popin__back"
            onClick={onClose}
            aria-label={returnLabelEn}
          >
            <span className="legal-popin__back-icon" aria-hidden="true"></span>
            <span>{returnLabelEn}</span>
          </button>
        </header>
        <div className="legal-popin__body">
          <iframe
            src={`/${doc}`}
            title={DOC_TITLES[doc]}
            sandbox="allow-same-origin allow-forms allow-popups"
            loading="lazy"
          />
        </div>
      </div>
    </div>
  );
}
