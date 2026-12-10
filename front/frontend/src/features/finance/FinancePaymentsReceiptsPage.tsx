// Paiements et reçus — responsable financier.
// Le client choisit 50 %, 100 % ou le solde restant, consulte les numéros
// officiels MTN Money et Airtel Money d'ALL BUSINESS et transmet sa preuve. Le responsable
// financier vérifie manuellement la transaction, confirme le paiement réellement
// constaté et génère le reçu correspondant. Aucune passerelle externe.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  Hash,
  ReceiptText,
  RotateCcw,
  Search,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  paymentsApi,
  receiptsApi,
  type ClientPaymentRequest,
  type PaymentInstructions,
  type ReceiptItem,
} from '../../api/endpoints';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { formatDate, formatDateTime } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentSpinner } from '../agent-centre-appel/agent-ui';
import {
  asList,
  FinanceBadges,
  FinanceFilters,
  FinancePageHead,
  money,
  text,
  type FinanceBadgeItem,
} from './finance-shared';

const CHOICE_LABELS: Record<string, string> = {
  half: '50 % du montant',
  full: '100 % du montant',
  balance: 'Solde restant',
};

const STATUS_LABELS: Record<string, string> = {
  requested: 'En attente de preuve',
  proof_submitted: 'Preuve à vérifier',
  confirmed: 'Paiement confirmé',
  rejected: 'Rejeté',
};

type Filter = 'all' | 'proof_submitted' | 'requested' | 'confirmed' | 'rejected';

export function FinancePaymentsReceiptsPage() {
  const [rows, setRows] = useState<ClientPaymentRequest[]>([]);
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [instructions, setInstructions] = useState<PaymentInstructions>({
    mtnMoneyNumber: '',
    airtelMoneyNumber: '',
    instructions: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice);
  const [busy, setBusy] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('proof_submitted');
  const [period, setPeriod] = useState('all');
  const [mtnDraft, setMtnDraft] = useState('');
  const [numberDraft, setNumberDraft] = useState('');
  const [instructionsDraft, setInstructionsDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [modelUrl, setModelUrl] = useState('');
  const [modelBusy, setModelBusy] = useState(false);
  const [decision, setDecision] = useState<{ row: ClientPaymentRequest; action: 'confirm' | 'reject' } | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reqRes, recRes, info] = await Promise.all([
        paymentsApi.requests({ scope: 'all' }),
        receiptsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null),
        paymentsApi.instructions().catch(() => null),
      ]);
      setRows(asList(reqRes));
      setReceipts(asList(recRes));
      if (info) {
        setInstructions(info);
        setMtnDraft((current) => current || info.mtnMoneyNumber);
        setNumberDraft((current) => current || info.airtelMoneyNumber);
        setInstructionsDraft((current) => current || info.instructions);
      }
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les paiements clients sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    return () => window.clearInterval(timer);
  }, [load]);

  // Les URL d'aperçu PDF sont libérées à la fermeture du modèle.
  useEffect(() => () => {
    if (modelUrl) URL.revokeObjectURL(modelUrl);
  }, [modelUrl]);

  const cutoff = useMemo(() => {
    if (period === 'all') return null;
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (Number(period) - 1));
    return date;
  }, [period]);

  const searched = useMemo(() => {
    const needle = appliedSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (cutoff && new Date(row.createdAt) < cutoff) return false;
      if (!needle) return true;
      return `${row.publicId} ${row.missionPublicId ?? ''} ${row.missionTitle ?? ''} ${
        row.clientName ?? ''
      } ${row.transactionReference ?? ''}`
        .toLowerCase()
        .includes(needle);
    });
  }, [rows, appliedSearch, cutoff]);

  const counts = useMemo(
    () => ({
      proof: rows.filter((row) => row.status === 'proof_submitted').length,
      waiting: rows.filter((row) => row.status === 'requested').length,
      confirmed: rows.filter((row) => row.status === 'confirmed').length,
      rejected: rows.filter((row) => row.status === 'rejected').length,
    }),
    [rows],
  );

  const visible = filter === 'all' ? searched : searched.filter((row) => row.status === filter);

  const badges: FinanceBadgeItem[] = [
    { key: 'proof_submitted', label: 'Preuves à vérifier', value: counts.proof, tone: 'warning' },
    { key: 'requested', label: 'En attente de preuve', value: counts.waiting, tone: 'neutral' },
    { key: 'confirmed', label: 'Paiements confirmés', value: counts.confirmed, tone: 'success' },
    { key: 'rejected', label: 'Preuves rejetées', value: counts.rejected, tone: 'danger' },
    { key: 'all', label: 'Reçus générés', value: receipts.length, tone: 'info' },
  ];

  const saveInstructions = async () => {
    setBusy('instructions');
    setError('');
    try {
      const saved = await paymentsApi.updateInstructions({
        mtnMoneyNumber: mtnDraft.trim(),
        airtelMoneyNumber: numberDraft.trim(),
        instructions: instructionsDraft.trim(),
      });
      setInstructions(saved);
      setEditing(false);
      setNotice('Numéros officiels MTN Money et Airtel Money enregistrés.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement refusé.');
    } finally {
      setBusy('');
    }
  };

  const submitDecision = async () => {
    if (!decision) return;
    if (decision.action === 'reject' && reason.trim().length < 5) {
      setError('Un motif de 5 caractères minimum est obligatoire pour rejeter la preuve.');
      return;
    }
    setBusy(decision.row.publicId);
    setError('');
    try {
      const result = await paymentsApi.reviewRequest(
        decision.row.publicId,
        decision.action,
        decision.action === 'reject' ? reason.trim() : undefined,
      );
      setNotice(
        decision.action === 'confirm'
          ? `Paiement de ${money(result.amount)} confirmé. Reçu ${result.receiptReference ?? ''} généré.`
          : 'Preuve de paiement rejetée. Le client est informé du motif.',
      );
      setDecision(null);
      setReason('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Décision impossible.');
    } finally {
      setBusy('');
    }
  };

  const openModel = async () => {
    setModelBusy(true);
    setError('');
    try {
      const url = await receiptsApi.modelViewUrl();
      setModelUrl((current) => {
        if (current) URL.revokeObjectURL(current);
        return url;
      });
      setModelOpen(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Le modèle de reçu est indisponible.');
    } finally {
      setModelBusy(false);
    }
  };

  const downloadModel = async () => {
    setError('');
    try {
      await receiptsApi.modelPdf();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléchargement du modèle impossible.');
    }
  };

  return (
    <>
      <FinancePageHead
        title="Paiements et reçus"
        subtitle="Choix de paiement des clients, vérification manuelle des transactions MTN Money / Airtel Money et reçus générés."
        actions={
          <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={modelBusy} onClick={() => void openModel()}>
            <Eye size={14} /> {modelBusy ? 'Ouverture…' : 'Consulter le modèle du reçu'}
          </button>
        }
      />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <section className="cp-card fin-payment-instructions" style={{ marginBottom: 24 }}>
        <div className="cp-card__head">
          <div>
            <h2><Smartphone size={16} /> Numéros officiels de paiement</h2>
            <p>Deux numéros distincts, utilisés pour les paiements clients et repris dans les instructions de l’ordre de mission.</p>
          </div>
          {!editing ? (
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => setEditing(true)}>
              <Hash size={14} /> Modifier
            </button>
          ) : null}
        </div>
        <div className="cp-card__body">
          {!editing ? (
            <>
              <div className="cp-kv"><span>Numéro MTN Money</span><strong>{text(instructions.mtnMoneyNumber, 'Non renseigné')}</strong></div>
              <div className="cp-kv"><span>Numéro Airtel Money</span><strong>{text(instructions.airtelMoneyNumber, 'Non renseigné')}</strong></div>
              <div className="cp-kv"><span>Instructions client</span><strong style={{ whiteSpace: 'pre-wrap' }}>{text(instructions.instructions)}</strong></div>
            </>
          ) : (
            <>
              <div className="cp-form-grid">
                <label className="cp-field">
                  <span>Numéro officiel MTN Money *</span>
                  <input
                    className="cp-input"
                    value={mtnDraft}
                    onChange={(event) => setMtnDraft(event.target.value)}
                    placeholder="+242 05 000 00 00"
                  />
                </label>
                <label className="cp-field">
                  <span>Numéro officiel Airtel Money *</span>
                  <input
                    className="cp-input"
                    value={numberDraft}
                    onChange={(event) => setNumberDraft(event.target.value)}
                    placeholder="+242 06 000 00 00"
                  />
                </label>
              </div>
              <label className="cp-field">
                <span>Instructions de paiement communiquées au client</span>
                <textarea
                  className="cp-textarea"
                  rows={3}
                  value={instructionsDraft}
                  onChange={(event) => setInstructionsDraft(event.target.value)}
                />
              </label>
              <div className="row-actions" style={{ marginTop: 10 }}>
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy === 'instructions'} onClick={() => void saveInstructions()}>
                  {busy === 'instructions' ? 'Enregistrement…' : 'Enregistrer'}
                </button>
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setEditing(false)}>
                  Annuler
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      <FinanceBadges
        items={badges}
        active={filter}
        onSelect={(key) => setFilter(key as Filter)}
        ariaLabel="États des paiements clients"
      />

      <FinanceFilters
        search={search}
        onSearch={setSearch}
        onApply={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
          setFilter('proof_submitted');
          setPeriod('all');
        }}
        placeholder="Client, mission, référence MTN / Airtel Money…"
      >
        <label className="cp-field">
          <span>État</span>
          <select className="cp-select" value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
            <option value="all">Tous les paiements</option>
            <option value="proof_submitted">Preuves à vérifier</option>
            <option value="requested">En attente de preuve</option>
            <option value="confirmed">Confirmés</option>
            <option value="rejected">Rejetés</option>
          </select>
        </label>
        <label className="cp-field">
          <span>Période</span>
          <select className="cp-select" value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="all">Toutes les périodes</option>
            <option value="7">7 derniers jours</option>
            <option value="30">30 derniers jours</option>
            <option value="90">90 derniers jours</option>
          </select>
        </label>
      </FinanceFilters>

      {loading ? <AgentSpinner label="Chargement des paiements clients…" /> : null}
      {!loading && searched.length === 0 ? (
        <AgentEmpty
          title="Aucun choix de paiement"
          hint="Les choix effectués par les clients depuis leur ordre de mission apparaîtront ici."
        />
      ) : null}
      {!loading && searched.length > 0 && visible.length === 0 ? <AgentNoResult /> : null}

      {!loading && visible.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table ops-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Mission</th>
                <th>Choix</th>
                <th>Montant</th>
                <th>Référence MTN / Airtel</th>
                <th>Preuve</th>
                <th>État</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.publicId}>
                  <td data-label="Client"><strong>{text(row.clientName)}</strong><div className="cp-hint">{row.publicId}</div></td>
                  <td data-label="Mission"><strong>{text(row.missionPublicId)}</strong><div className="cp-hint">{text(row.missionTitle)}</div></td>
                  <td data-label="Choix">{CHOICE_LABELS[row.choice] ?? row.choice}</td>
                  <td data-label="Montant" className="cp-money">{money(row.amount)}</td>
                  <td data-label="Référence MTN / Airtel" className="is-muted">{text(row.transactionReference)}</td>
                  <td data-label="Preuve">
                    {row.proofFilePublicId ? (
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost cp-btn--sm"
                        onClick={() => void paymentsApi.downloadProof(row.publicId, row.proofFileName || 'preuve-paiement')}
                      >
                        <Download size={14} /> Consulter
                      </button>
                    ) : (
                      <span className="cp-hint">Aucune</span>
                    )}
                  </td>
                  <td data-label="État">
                    <span className={`cp-badge cp-badge--${row.status === 'confirmed' ? 'success' : row.status === 'rejected' ? 'danger' : row.status === 'proof_submitted' ? 'warning' : 'neutral'}`}>
                      {STATUS_LABELS[row.status] ?? row.status}
                    </span>
                    <div className="cp-hint">{formatDate(row.createdAt)}</div>
                  </td>
                  <td data-label="Actions">
                    <div className="ops-actions-wrap">
                      {row.status === 'proof_submitted' ? (
                        <>
                          <button
                            type="button"
                            className="cp-btn cp-btn--primary cp-btn--sm"
                            disabled={!instructions.mtnMoneyNumber || !instructions.airtelMoneyNumber}
                            title={instructions.mtnMoneyNumber && instructions.airtelMoneyNumber ? 'Confirmer après vérification manuelle' : 'Renseignez d’abord les deux numéros officiels de paiement'}
                            onClick={() => { setReason(''); setDecision({ row, action: 'confirm' }); }}
                          >
                            <CheckCircle2 size={14} /> Confirmer
                          </button>
                          <button
                            type="button"
                            className="cp-btn cp-btn--danger cp-btn--sm"
                            onClick={() => { setReason(''); setDecision({ row, action: 'reject' }); }}
                          >
                            <XCircle size={14} /> Rejeter
                          </button>
                        </>
                      ) : row.status === 'confirmed' && row.receiptReference ? (
                        <span className="cp-hint"><ReceiptText size={13} /> {row.receiptReference}</span>
                      ) : (
                        <span className="cp-hint">{row.rejectionReason || '—'}</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <section className="cp-card" style={{ marginTop: 18 }}>
        <div className="cp-card__head">
          <div>
            <h2><FileCheck2 size={16} /> Reçus générés</h2>
            <p>Reçus consultables et téléchargeables, correspondant exactement aux montants vérifiés.</p>
          </div>
        </div>
        <div className="cp-card__body">
          {receipts.length === 0 ? (
            <p className="cp-hint">Aucun reçu émis pour le moment.</p>
          ) : (
            <div className="cp-table-wrap">
              <table className="cp-table">
                <thead><tr><th>Référence</th><th>Mission</th><th>Montant</th><th>Émis le</th><th>Statut</th><th>PDF</th></tr></thead>
                <tbody>
                  {receipts.slice(0, 40).map((receipt) => (
                    <tr key={receipt.reference}>
                      <td className="is-strong">{receipt.reference}</td>
                      <td className="is-muted">{text(receipt.missionPublicId)}</td>
                      <td>{money(receipt.amount)}</td>
                      <td className="is-muted">{formatDateTime(receipt.issuedAt)}</td>
                      <td><span className={`cp-badge cp-badge--${receipt.status === 'issued' ? 'success' : 'neutral'}`}>{receipt.status === 'issued' ? 'Émis' : receipt.status}</span></td>
                      <td>
                        <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => void receiptsApi.downloadPdf(receipt.reference)}>
                          <Download size={14} /> Télécharger
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {modelOpen ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModelOpen(false); }}>
          <section className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Modèle de reçu">
            <header className="cp-modal__head">
              <div>
                <h2>Modèle de reçu ALL BUSINESS</h2>
                <small>Document de démonstration rendu par le même générateur que les reçus émis (QR code inclus).</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setModelOpen(false)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              {modelUrl ? (
                <iframe
                  title="Aperçu du modèle de reçu"
                  src={modelUrl}
                  style={{ width: '100%', height: '68vh', border: '1px solid var(--cp-line)', borderRadius: 10 }}
                />
              ) : (
                <p className="cp-hint">Chargement du modèle…</p>
              )}
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setModelOpen(false)}>Fermer</button>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void downloadModel()}>
                <Download size={14} /> Télécharger le modèle
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {decision ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Décision sur le paiement">
            <header className="cp-modal__head">
              <div>
                <h2>{decision.action === 'confirm' ? 'Confirmer le paiement' : 'Rejeter la preuve de paiement'}</h2>
                <small>
                  {text(decision.row.clientName)} · {money(decision.row.amount)} · {text(decision.row.missionPublicId)}
                </small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setDecision(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="cp-alert cp-alert--info">
                {decision.action === 'confirm'
                  ? 'Vérifiez d’abord la transaction sur le compte MTN Money ou Airtel Money officiel utilisé par le client. Le reçu correspondra exactement au montant constaté.'
                  : 'Le motif est communiqué au client, qui pourra transmettre une nouvelle preuve.'}
              </div>
              {decision.action === 'reject' ? (
                <label className="cp-field">
                  <span>Motif du rejet (obligatoire)</span>
                  <textarea className="cp-textarea" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Transaction introuvable, montant incorrect…" />
                </label>
              ) : null}
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setDecision(null)}>Annuler</button>
              <button
                type="button"
                className={`cp-btn ${decision.action === 'reject' ? 'cp-btn--danger' : 'cp-btn--primary'} cp-btn--sm`}
                disabled={busy === decision.row.publicId || (decision.action === 'reject' && reason.trim().length < 5)}
                onClick={() => void submitDecision()}
              >
                {busy === decision.row.publicId
                  ? 'Enregistrement…'
                  : decision.action === 'confirm'
                    ? 'Confirmer et générer le reçu'
                    : 'Rejeter la preuve'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      <p className="cp-hint" style={{ marginTop: 12 }}>
        Aucun prestataire ne démarre sa mission avant la validation financière et la confirmation du paiement requis.
        La vérification des paiements MTN Money et Airtel Money reste manuelle : aucune passerelle de paiement externe n’est utilisée.
      </p>
    </>
  );
}
