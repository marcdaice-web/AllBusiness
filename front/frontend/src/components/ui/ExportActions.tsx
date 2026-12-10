// Espace d'exportation : exactement DEUX options, PDF et Excel, alignées en haut
// à droite de la partie concernée. La permission « export.run » reste vérifiée
// côté API : masquer les boutons n'est qu'un confort visuel.
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { exportsApi, type ExportResource } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';

export function ExportActions({
  resource,
  label = 'Exporter',
}: {
  resource: ExportResource;
  label?: string;
}) {
  const { permissions } = useAuth();
  const [busy, setBusy] = useState<'pdf' | 'xlsx' | null>(null);
  const [error, setError] = useState('');

  if (!permissions.includes('export.run')) return null;

  const run = async (format: 'pdf' | 'xlsx') => {
    setBusy(format);
    setError('');
    try {
      await exportsApi.download(resource, format);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Export impossible — réessayez.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="export-actions" aria-label={label}>
      <span className="export-actions__label">{label}</span>
      <button type="button" className="export-chip" onClick={() => void run('pdf')} disabled={busy !== null}>
        <span aria-hidden="true">PDF</span>
        {busy === 'pdf' ? '…' : ''}
      </button>
      <button type="button" className="export-chip" onClick={() => void run('xlsx')} disabled={busy !== null}>
        <span aria-hidden="true">XLS</span>
        {busy === 'xlsx' ? '…' : ''}
      </button>
      {error ? <span className="export-actions__error" role="alert">{error}</span> : null}
    </div>
  );
}
