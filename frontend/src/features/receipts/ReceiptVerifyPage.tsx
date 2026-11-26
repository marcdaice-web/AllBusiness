// Vérification PUBLIQUE d'un reçu (§20.8) — aucune authentification requise.
import { useState } from 'react';
import { Alert, Badge, Button, Input } from '../../components/ui';
import { formatDateTime } from '../../common/format';

interface VerifyResult {
  valid: boolean;
  reference?: string;
  type?: string;
  status?: string;
  issuedAt?: string;
  amount?: number;
}

export function ReceiptVerifyPage() {
  const [reference, setReference] = useState('');
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const response = await fetch(`/api/v1/receipts/verify/${encodeURIComponent(reference.trim())}`);
      const payload = (await response.json()) as { success: boolean; data: VerifyResult; error?: { message: string } };
      if (!payload.success) setError(payload.error?.message ?? 'Vérification impossible.');
      else setResult(payload.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vérification impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={check}>
        <h1>Vérifier un reçu</h1>
        <p className="auth-card__lead">
          Saisissez la référence imprimée sur le Reçu (type AB-PAY-2026-00001 par exemple).
        </p>
        {error ? <Alert kind="error">{error}</Alert> : null}
        <Input
          label="Référence du Reçu"
          value={reference}
          onChange={setReference}
          required
          placeholder="AB-PAY-2026-00001"
        />
        <Button type="submit" disabled={busy}>{busy ? 'Vérification…' : 'Vérifier'}</Button>

        {result !== null ? (
          result.valid ? (
            <Alert kind="success">
              <strong>Reçu authentique.</strong> Type {result.type} · statut « {result.status} » ·
              {result.issuedAt ? ` émis le ${formatDateTime(result.issuedAt)}` : ''}.
              La vérification confirme l'authenticité sans exposer les données confidentielles du dossier.
            </Alert>
          ) : (
            <Alert kind="error">Aucun reçu correspondant — la référence saisie n'est pas reconnue.</Alert>
          )
        ) : null}
        {result?.status === 'cancelled' ? (
          <p style={{ marginTop: 10 }}><Badge status="cancelled" label="Refusé / annulé" /> Ce reçu a été annulé de façon tracée.</p>
        ) : null}
        <p className="auth-card__footer">
          <a href="/">← Retour à l'accueil</a>
        </p>
      </form>
    </div>
  );
}
