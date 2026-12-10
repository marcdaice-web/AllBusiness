// Reçus -- ALL BUSINESS : liste, téléchargement, annulation tracée.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Eye } from 'lucide-react';
import { ApiError } from '../../api/client';
import { receiptsApi, type ReceiptItem } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Empty, Input, Modal, Select, Spinner, DataTable } from '../../components/ui';
import { formatDateTime, formatFcfa } from '../../common/format';

const STATUSES = [
  { value: 'paye', label: 'Payé' },
  { value: 'attente', label: 'En attente' },
  { value: 'echec', label: 'Échoué' },
];

const TYPE_OPTIONS = [
  { value: 'recent', label: 'Récent' },
  { value: 'old', label: 'Ancien' },
];

export function ReceiptsPage() {
  const { can } = useAuth();
  const seeAll = can('receipt.view_all');
  const [items, setItems] = useState<ReceiptItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [cancel, setCancel] = useState<ReceiptItem | null>(null);
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewRef, setPreviewRef] = useState<string | null>(null);
  const [modelPreviewUrl, setModelPreviewUrl] = useState<string | null>(null);

  const receiptStatusLabel = (value: string): string => ({
    issued: 'Payé',
    pending: 'En attente',
    cancelled: 'Échoué',
    replaced: 'Échoué',
    failed: 'Échoué',
  }[value] ?? value);

  const receiptTypeLabel = (value: string): string => ({
    VAL: 'Validation',
    OM: 'Ordre de mission',
    PAY: 'Paiement',
    BNK: 'Opération bancaire',
    JRN: 'Écriture comptable',
  }[value] ?? value);

  const load = useCallback(async (statusFilter: string) => {
    setLoading(true);
    try {
      const res = await receiptsApi.list({
        pageSize: 100,
        ...(seeAll ? { scope: 'all' } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      const list = Array.isArray(res) ? res : res.items;
      setItems(list);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setLoading(false);
    }
  }, [seeAll]);

  useEffect(() => { void load(status); }, [load, status]);

  const filteredItems = useMemo(() => {
    if (!typeFilter) return items;
    const limit = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return items.filter((item) => {
      const issued = new Date(item.issuedAt).getTime();
      const recent = Number.isNaN(issued) ? true : issued >= limit;
      return typeFilter === 'recent' ? recent : !recent;
    });
  }, [items, typeFilter]);

  const doDownload = async (reference: string) => {
    setError('');
    try {
      await receiptsApi.downloadPdf(reference);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléchargement du PDF impossible.');
    }
  };

  const openModel = async () => {
    try {
      const url = await receiptsApi.modelViewUrl();
      if (modelPreviewUrl) URL.revokeObjectURL(modelPreviewUrl);
      setModelPreviewUrl(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Consultation du modèle impossible.');
    }
  };

  const doConsult = async (reference: string) => {
    setError('');
    try {
      const url = await receiptsApi.viewUrl(reference);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(url);
      setPreviewRef(reference);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Consultation du reçu impossible.');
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
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <Link
          to="/reversements"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px',
            border: '1px solid #d1d5db', borderRadius: 8, background: '#ffffff',
            color: '#000000', fontWeight: 600, textDecoration: 'none',
          }}
        >
          <ArrowLeft size={15} color="#000000" /> Retour
        </Link>
        <h1 style={{ margin: 0, color: '#000000', fontSize: 22, fontWeight: 700, textDecoration: 'none' }}>Reçu</h1>
        <Button variant="secondary" onClick={() => void openModel()}>Modèle de reçu</Button>
      </div>
      <section
        className="card receipts-filters"
        aria-label="Filtres des reçus"
        style={{ display: 'flex', alignItems: 'end', gap: 8, flexWrap: 'wrap', padding: 10 }}
      >
        <Select
          label="Type"
          value={typeFilter}
          onChange={(v) => setTypeFilter(v)}
          options={TYPE_OPTIONS}
          allowEmpty
          emptyLabel="Tous"
        />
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

      {filteredItems.length === 0 ? (
        <Empty>Aucun reçu ne correspond aux filtres sélectionnés.</Empty>
      ) : (
        <DataTable
          columns={[
            { key: 'ref', header: 'Référence' },
            { key: 'type', header: 'Type' },
            { key: 'amount', header: 'Montant' },
            { key: 'status', header: 'Statut' },
            { key: 'issued', header: 'Émis le' },
            { key: 'a', header: 'Action' },
          ]}
          rows={filteredItems.map((r) => [
            r.reference,
            receiptTypeLabel(r.type),
            <span className="money">{formatFcfa(r.amount ?? 0)}</span>,
            <Badge status={r.status} label={receiptStatusLabel(r.status)} />,
            formatDateTime(r.issuedAt),
            <span style={{ display: 'flex', gap: 4 }}>
              <Button variant="secondary" onClick={() => void doConsult(r.reference)} title="Consulter" aria-label="Consulter"><Eye size={15} /></Button>
              <Button variant="secondary" onClick={() => void doDownload(r.reference)} title="Télécharger" aria-label="Télécharger"><Download size={15} /></Button>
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

      <Modal open={previewUrl !== null} title={`Reçu — ${previewRef ?? ''}`} onClose={() => { if (previewUrl) URL.revokeObjectURL(previewUrl); setPreviewUrl(null); setPreviewRef(null); }}>
        {previewUrl ? (
          <iframe src={previewUrl} title={`Reçu ${previewRef}`} style={{ width: '100%', height: '72vh', border: 0, borderRadius: 8 }} />
        ) : (
          <Spinner label="Chargement du reçu…" />
        )}
      </Modal>

      <Modal open={modelPreviewUrl !== null} title="Modèle de reçu — ALL BUSINESS" onClose={() => { if (modelPreviewUrl) URL.revokeObjectURL(modelPreviewUrl); setModelPreviewUrl(null); }}>
        {modelPreviewUrl ? (
          <iframe src={modelPreviewUrl} title="Modèle de reçu" style={{ width: '100%', height: '72vh', border: 0, borderRadius: 8 }} />
        ) : (
          <Spinner label="Chargement du modèle…" />
        )}
      </Modal>
    </>
  );
}
