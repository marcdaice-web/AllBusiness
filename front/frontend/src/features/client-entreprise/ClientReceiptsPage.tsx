// Mes reçus — espace client entreprise (style cp-).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Eye, ReceiptText, RotateCcw, Search } from 'lucide-react';
import { receiptsApi, type ReceiptItem } from '../../api/endpoints';
import { ReceiptModel } from '../../components/receipts/ReceiptModel';
import {
  CAlert,
  CEmpty,
  CModal,
  CPageHead,
  CPanel,
  CSpinner,
  StatusBadge,
  errorMessage,
  formatDateTime,
  formatFcfa,
} from './client-ui';

const STATUS_LABELS: Record<string, string> = {
  issued: 'Confirmé',
  paid: 'Payé',
  pending: 'En attente',
  cancelled: 'Annulé',
  failed: 'Échoué',
};

const METHOD_LABELS: Record<string, string> = {
  mtn_momo: 'MTN Money',
  airtel_money: 'Airtel Money',
  bank_transfer: 'Virement bancaire',
  cash: 'Espèces',
  manual: 'Paiement manuel',
  card: 'Carte',
};

function methodLabel(method?: string | null): string {
  if (!method) return '—';
  return METHOD_LABELS[method] ?? method;
}

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

function operationLabel(r: ReceiptItem): string {
  return r.missionTitle || r.label || r.missionPublicId || 'Paiement de mission';
}

export function ClientReceiptsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<ReceiptItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [downloading, setDownloading] = useState('');
  const [previewItem, setPreviewItem] = useState<ReceiptItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // L'API plafonne pageSize à 100 : au-delà, la requête est rejetée (422) et la
      // page « Mes reçus » restait vide alors que les reçus existaient.
      const res = await receiptsApi.list({ pageSize: 100 });
      const list = Array.isArray(res) ? res : res.items ?? [];
      // Un reçu n'est affiché que s'il correspond à un paiement réellement
      // confirmé par le responsable financier (ou à un reversement émis).
      // Uniquement les reçus confirmés/émis : pas de brouillon, pas d'annulé.
      setItems(list.filter((r) => r.status === 'issued'));
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Vos reçus sont momentanément indisponibles.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const types = useMemo(
    () => Array.from(new Set(items.map((r) => r.type).filter(Boolean))),
    [items],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((r) => {
      if (status && r.status !== status) return false;
      if (type && r.type !== type) return false;
      if (term) {
        const haystack = `${r.reference} ${operationLabel(r)} ${r.missionPublicId ?? ''} ${methodLabel(r.paymentMethod)}`;
        if (!haystack.toLowerCase().includes(term)) return false;
      }
      return true;
    });
  }, [items, status, type, search]);

  const stats = useMemo(() => ({
    count: filtered.length,
    total: filtered.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
  }), [filtered]);

  const resetFilters = () => {
    setStatus('');
    setType('');
    setSearch('');
  };

  const download = async (reference: string) => {
    setDownloading(reference);
    setError('');
    try {
      await receiptsApi.downloadPdf(reference);
    } catch (err) {
      setError(errorMessage(err, 'Téléchargement du reçu impossible.'));
    } finally {
      setDownloading('');
    }
  };

  const openPreview = async (item: ReceiptItem) => {
    setPreviewItem(item);
    setPreviewLoading(true);
    setPreviewUrl('');
    try {
      const url = await receiptsApi.viewUrl(item.reference);
      setPreviewUrl(url);
    } catch (err) {
      setError(errorMessage(err, 'Prévisualisation du reçu impossible.'));
    } finally {
      setPreviewLoading(false);
    }
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setPreviewItem(null);
  };

  if (loading) return <CSpinner label="Chargement de vos reçus…" />;

  return (
    <>
      <CPageHead
        title="Mes reçus"
        subtitle="Reçus PDF émis après vérification et confirmation de vos paiements par le responsable financier."
        actions={
          <>
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-entreprise/paiements')}><ArrowLeft size={15} /> Paiements</button>
            <button type="button" className="cp-btn cp-btn--ghost" onClick={() => setModelOpen(true)}>Modèle</button>
          </>
        }
      />
      {error ? <CAlert kind="error">{error}</CAlert> : null}

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <div className="cp-stat"><span className="cp-stat__value">{stats.count}</span><span className="cp-stat__label">Reçus affichés</span></div>
        <div className="cp-stat"><span className="cp-stat__value">{formatFcfa(stats.total)}</span><span className="cp-stat__label">Montant cumulé</span></div>
      </div>

      <CPanel title="Filtres" subtitle="Deux filtres et une recherche pour retrouver rapidement un reçu.">
        <div className="cp-form-grid">
          <label className="cp-field">
            <span>Recherche</span>
            <div className="cp-search">
              <Search size={15} />
              <input className="cp-input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Référence, mission, mode de paiement…" />
            </div>
          </label>
          <label className="cp-field">
            <span>Statut</span>
            <select className="cp-select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Tous les statuts</option>
              <option value="issued">Confirmé</option>
              <option value="cancelled">Annulé</option>
            </select>
          </label>
        </div>
        <div className="cp-row" style={{ marginTop: 8 }}>
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={resetFilters}><RotateCcw size={14} /> Réinitialiser</button>
          <span className="cp-hint">{filtered.length} reçu(s) correspondant(s)</span>
        </div>
      </CPanel>
      {/* Filtre « Type de reçu » supprimé conformément aux spécifications. */}

      {filtered.length === 0 ? (
        <CEmpty icon={ReceiptText}>Aucun reçu confirmé ne correspond aux filtres sélectionnés.</CEmpty>
      ) : (
        <CPanel title="Reçus confirmés" subtitle={`${filtered.length} reçu(s).`}>
          <div className="cp-table-wrap" style={{ boxShadow: 'none' }}>
            <table className="cp-table" style={{ minWidth: 780 }}>
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Opération / mission</th>
                  <th>Montant</th>
                  <th>Date</th>
                  <th>Mode de paiement</th>
                  <th>Statut</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.reference}>
                    <td className="is-ref">{r.reference}</td>
                    <td className="is-muted">{operationLabel(r)}</td>
                    <td className="cp-money">{formatFcfa(r.amount)}</td>
                    <td className="is-muted">{formatDateTime(r.issuedAt)}</td>
                    <td className="is-muted">{methodLabel(r.paymentMethod)}</td>
                    <td><StatusBadge status={r.status} label={statusLabel(r.status)} /></td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost cp-btn--sm"
                        style={{ color: '#2563eb' }}
                        onClick={() => void openPreview(r)}
                        title="Consulter le reçu"
                        aria-label={`Consulter le reçu ${r.reference}`}
                      >
                        <Eye size={16} />
                      </button>
                      <button
                        type="button"
                        className="cp-btn cp-btn--secondary cp-btn--sm"
                        disabled={downloading === r.reference}
                        onClick={() => void download(r.reference)}
                        title="Télécharger le PDF"
                      >
                        <Download size={14} /> {downloading === r.reference ? 'PDF…' : 'PDF'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CPanel>
      )}

      <CModal open={modelOpen} title="Modèle de reçu" onClose={() => setModelOpen(false)}>
        <p className="cp-hint" style={{ marginBottom: 12 }}>
          Aperçu réel du reçu remis pour chaque paiement confirmé. Les informations affichées ici sont celles d’un exemple.
        </p>
        <ReceiptModel />
        <div style={{ marginTop: 12, textAlign: 'right' }}>
          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setModelOpen(false)}>Fermer</button>
        </div>
      </CModal>

      {previewItem ? (
        <CModal open title={`Reçu ${previewItem.reference}`} onClose={closePreview}>
          <div className="cp-kv"><span>Référence</span><strong>{previewItem.reference}</strong></div>
          <div className="cp-kv"><span>Opération / mission</span><strong>{operationLabel(previewItem)}</strong></div>
          <div className="cp-kv"><span>Montant</span><strong>{formatFcfa(previewItem.amount)}</strong></div>
          <div className="cp-kv"><span>Date</span><strong>{formatDateTime(previewItem.issuedAt)}</strong></div>
          <div className="cp-kv"><span>Mode de paiement</span><strong>{methodLabel(previewItem.paymentMethod)}</strong></div>
          <div className="cp-kv"><span>Statut</span><strong>{statusLabel(previewItem.status)}</strong></div>
          {previewLoading ? <CSpinner label="Préparation de l’aperçu…" /> : null}
          {previewUrl ? (
            <div style={{ width: '100%', height: 'auto', maxHeight: 400, border: '1px solid var(--cp-line)', borderRadius: 8, overflow: 'hidden' }}>
              <iframe title={`Reçu ${previewItem.reference}`} src={previewUrl} style={{ width: '100%', height: 320, border: 0 }} />
            </div>
          ) : null}
          {previewUrl ? (
            <div style={{ marginTop: 8, textAlign: 'right' }}>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void download(previewItem.reference)}><Download size={14} /> PDF</button>
            </div>
          ) : null}
          <div style={{ marginTop: 8, justifyContent: 'flex-end', display: 'flex' }}>
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={closePreview}>Fermer</button>
          </div>
        </CModal>
      ) : null}
    </>
  );
}
