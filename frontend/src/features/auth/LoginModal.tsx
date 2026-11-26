// Modale de connexion -- ouvrir depuis la page publique sans quitter la page.
import { useEffect, useRef } from 'react';
import { LoginPage } from './LoginPage';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
}

export function LoginModal({ open, onClose }: LoginModalProps) {
  const backdropRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="login-modal" role="dialog" aria-modal="true" aria-label="Connexion">
      {/* Arrière-plan : l'application ALL BUSINESS elle-même, floutée */}
      <div className="login-modal__backdrop" ref={backdropRef} />
      <div className="login-dialog">
        <LoginPage onClose={onClose} />
      </div>
    </div>
  );
}
