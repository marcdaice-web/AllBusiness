// Reçus -- ALL BUSINESS : liste, téléchargement, annulation tracée.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { receiptsApi, type ReceiptItem } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Select, Spinner, DataTable } from '../../components/ui';
import { formatDateTime, formatFcfa } from '../../common/format';

const STATUSES = ['issued', 'cancelled', 'replaced'].map((s) => ({
  value: s,
  label: { issued: 'mis', cancelled: 'ANNULÉ', replaced: 'REMPLACÉ' }[s] ?? s,
}));

export function ReceiptsPage() {
  const { can } = useAuth();
  const seeAll = can('receipt.view_all');
  const [items, setItems] = useState<ReceiptItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [cancel, setCancel] = useState<ReceiptItem | null>(null);
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState('');

  const load = useCallback(async (statusFilter: string) => {
    setLoading(true);
    try {
      const res = await receiptsApi.list({ pageSize: 100, ...(statusFilter ? { status: statusFilter } : {}) });
      const list = Array.isArray(res) ? res : res.items;
      setItems(list);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(status); }, [load, status]);

  const doDownload = async (reference: string) => {
    setError('');
    try {
      await receiptsApi.downloadPdf(reference);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléchargement du PDF impossible.');
    }
  };

  const doCancel = async () => {
    if (!cancel) return;
    setCancelError('');
    try {
      await receiptsApi.cancel(cancel.reference, reason);
      setCancel(null);
      setReason('');
      void load(status);
    } catch (err) {
      setCancelError(err instanceof ApiError ? err.message : 'Annulation refusée.');
    }
  };

  if (loading) return <Spinner label="Chargement des reçus…" />;

  return (
    <>
      <PageHeader
        title="Reçus"
        subtitle="Séries continues AB-TYPE-ANNÉE-00000. Les reçus validés ni modifiables, ni supprimables (R6)"
      />
      <section className="card receipts-filters" aria-label="Filtres des reçus">
        <Select
          label="Statut"
          value={status as ''}
          onChange={(v) => setStatus(v)}
          options={STATUSES}
          allowEmpty
          emptyLabel="Tous"
        />
      </section>
      {error ? <Alert kind="error">{error}</Alert> : null}

      {items.length === 0 ? (
        <Empty>Aucun Reçu  l'écran.</Empty>
      ) : (
        <DataTable
          columns={[
            { key: 'ref', header: 'Référence' },
            { key: 'type', header: 'Type' },
            { key: 'amount', header: 'Montant' },
            { key: 'status', header: 'Statut' },
            { key: 'issued', header: 'Émis le' },
            { key: 'a', header: 'Actions' },
          ]}
          rows={items.map((r) => [
            r.reference,
            r.type,
            <span className="money">{formatFcfa(r.amount)}</span>,
            <Badge status={r.status} />,
            formatDateTime(r.issuedAt),
            <span style={{ display: 'flex', gap: 6 }}>
              <Button variant="secondary" onClick={() => void doDownload(r.reference)}>PDF</Button>
              {r.status === 'issued' && seeAll && can('receipt.cancel') ? (
                <Button variant="danger" onClick={() => setCancel(r)}>Annuler (motif)</Button>
              ) : null}
            </span>,
          ])}
        />
      )}

      <Modal open={cancel !== null} title={`Annulation du reçu ${cancel?.reference ?? ''}`} onClose={() => setCancel(null)}>
        {cancelError ? <Alert kind="error">{cancelError}</Alert> : null}
        <p>L'annulation est JAMAIS une suppression : le motif et l\'agent sont conservés et la Vérification publique reflètera le statut (R6).</p>
        <Input label="Motif (obligatoire et tracé)" value={reason} onChange={setReason} required />
        <Button variant="danger" disabled={reason.trim().length < 5} onClick={() => void doCancel()}>
          Confirmer l'annulation
        </Button>
      </Modal>
    </>
  );
}
