// Bouton  Export CSV  réutilisable (12/20 --  Exporter les données ).
// La permission  export.run  est vrifie ct API ; ici le bouton est simplement
// masqué si l'utilisateur ne la possde pas (l'API reste la protection réelle, R8/3.4).
import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Alert } from './index';

export function ExportButton({ onExport, label = 'Export CSV' }: { onExport: () => Promise<void>; label?: string }) {
  const { permissions } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!permissions.includes('export.run')) return null;

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      await onExport();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export impossible -- réessayez dans un instant.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="export-btn-wrap">
      <button
        type="button"
        className="btn btn--ghost export-btn"
        onClick={run}
        disabled={busy}
        title="Tlcharger la liste au format CSV"
      >
        {busy ? 'Préparation...' : ` ${label}`}
      </button>
      {error ? <Alert kind="error">{error}</Alert> : null}
    </span>
  );
}
