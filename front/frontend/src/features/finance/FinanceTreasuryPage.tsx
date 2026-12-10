// Trésorerie globale — suivi des soldes et des mouvements financiers, entrées et
// sorties, comptes bancaires, MTN Mobile Money et Airtel Money. Les soldes sont
// calculés par le backend ; l'interface ne saisit aucun montant de solde.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Eye,
  Landmark,
  Plus,
  XCircle,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { financeApi, type TreasuryAccount } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDateTime } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentSpinner, StatusPill } from '../agent-centre-appel/agent-ui';
import {
  FinanceBadges,
  FinanceFilters,
  FinancePageHead,
  journalRows,
  money,
  statusLabel,
  text,
  type FinanceBadgeItem,
} from './finance-shared';
import '../../features/operations-manager/operations-manager.css';

interface Transfer {
  publicId: string;
  fromAccountCode: string;
  toAccountCode: string;
  amount: number;
  motif?: string;
  status: string;
  createdAt?: string;
  preparedByPublicId?: string;
  preparedByName?: string;
}

const STATUS_OPTIONS = ['pending_validation', 'approved', 'executed', 'rejected', 'failed'];

function toTransfer(row: Record<string, unknown>): Transfer {
  return {
    publicId: String(row.publicId ?? row.public_id ?? ''),
    fromAccountCode: String(row.fromAccountCode ?? row.from_account_code ?? '—'),
    toAccountCode: String(row.toAccountCode ?? row.to_account_code ?? '—'),
    amount: Number(row.amount ?? 0),
    motif: row.motif ? String(row.motif) : undefined,
    status: String(row.status ?? ''),
    createdAt: row.createdAt ? String(row.createdAt) : row.created_at ? String(row.created_at) : undefined,
    preparedByPublicId: row.preparedByPublicId
      ? String(row.preparedByPublicId)
      : row.prepared_by_public_id
        ? String(row.prepared_by_public_id)
        : undefined,
    preparedByName: row.preparedByName
      ? String(row.preparedByName)
      : row.prepared_by_name
        ? String(row.prepared_by_name)
        : undefined,
  };
}

function kindLabel(kind: string | undefined): string {
  if (kind === 'bank') return 'Banque';
  if (kind === 'mtn_momo') return 'MTN Mobile Money';
  if (kind === 'airtel_money') return 'Airtel Money';
  if (kind === 'cash') return 'Caisse';
  return kind ?? '—';
}

/** Export CSV du mouvement : sert de reçu téléchargeable, sans donnée inventée. */
function downloadTransfer(transfer: Transfer) {
  const rows = [
    ['Référence', transfer.publicId],
    ['Date et heure', transfer.createdAt ? formatDateTime(transfer.createdAt) : ''],
    ['Type', 'Transfert interne'],
    ['Motif', transfer.motif ?? ''],
    ['Compte source', transfer.fromAccountCode],
    ['Compte destination', transfer.toAccountCode],
    ['Montant (FCFA)', String(transfer.amount)],
    ['Opérateur', transfer.preparedByName ?? transfer.preparedByPublicId ?? ''],
    ['Statut', statusLabel(transfer.status)],
  ];
  const csv = rows.map((line) => line.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `mouvement-${transfer.publicId}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function FinanceTreasuryPage() {
  const { can } = useAuth();
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [journal, setJournal] = useState<{ totalDebit: number; totalCredit: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [movementType, setMovementType] = useState('all');
  const [period, setPeriod] = useState('all');
  const [detail, setDetail] = useState<Transfer | null>(null);
  const [busy, setBusy] = useState('');

  const [transferOpen, setTransferOpen] = useState(false);
  const [transferError, setTransferError] = useState('');
  const [form, setForm] = useState({ fromAccountCode: 'BANK', toAccountCode: 'CASH', amount: '', motif: '' });

  const canTransfer = can('finance.transfer');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [accountRes, transferRes, journalRes] = await Promise.all([
        financeApi.treasury(),
        canTransfer ? financeApi.transfers().catch(() => []) : Promise.resolve([]),
        financeApi.journal({ pageSize: 100 }).catch(() => null),
      ]);
      setAccounts(Array.isArray(accountRes) ? accountRes : []);
      setTransfers(Array.isArray(transferRes) ? transferRes.map(toTransfer) : []);
      setJournal(journalRows(journalRes).map((row) => ({ totalDebit: row.totalDebit, totalCredit: row.totalCredit })));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Trésorerie indisponible.');
    } finally {
      setLoading(false);
    }
  }, [canTransfer]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (accounts.length === 0) return;
    setForm((current) => ({
      ...current,
      fromAccountCode: accounts.some((a) => a.code === current.fromAccountCode) ? current.fromAccountCode : accounts[0].code,
      toAccountCode: accounts.some((a) => a.code === current.toAccountCode)
        ? current.toAccountCode
        : accounts[1]?.code ?? accounts[0].code,
    }));
  }, [accounts]);

  const cutoff = useMemo(() => {
    if (period === 'all') return null;
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (Number(period) - 1));
    return date;
  }, [period]);

  const visible = useMemo(() => {
    const needle = appliedSearch.trim().toLowerCase();
    return transfers.filter((transfer) => {
      if (status && transfer.status !== status) return false;
      if (accountFilter && transfer.fromAccountCode !== accountFilter && transfer.toAccountCode !== accountFilter) {
        return false;
      }
      if (movementType !== 'all' && movementType !== 'transfer') return false;
      if (cutoff && transfer.createdAt && new Date(transfer.createdAt) < cutoff) return false;
      if (!needle) return true;
      return `${transfer.publicId} ${transfer.fromAccountCode} ${transfer.toAccountCode} ${transfer.motif ?? ''}`
        .toLowerCase()
        .includes(needle);
    });
  }, [transfers, status, accountFilter, movementType, cutoff, appliedSearch]);

  const total = accounts.reduce((sum, account) => sum + Number(account.balance ?? 0), 0);
  const totalIn = journal.reduce((sum, row) => sum + row.totalCredit, 0);
  const totalOut = journal.reduce((sum, row) => sum + row.totalDebit, 0);
  const pending = transfers
    .filter((transfer) => ['pending_validation', 'approved'].includes(transfer.status))
    .reduce((sum, transfer) => sum + transfer.amount, 0);

  const badges: FinanceBadgeItem[] = [
    { key: 'total', label: 'Solde total disponible', value: money(total), tone: 'success' },
    { key: 'in', label: 'Total des entrées', value: money(totalIn), tone: 'info' },
    { key: 'out', label: 'Total des sorties', value: money(totalOut), tone: 'warning' },
    { key: 'pending', label: 'Montants en attente ou immobilisés', value: money(pending), tone: 'danger' },
  ];

  const accountName = (code: string) => accounts.find((account) => account.code === code);
  const accountMeans = (code: string) => kindLabel(accountName(code)?.kind);

  const act = async (label: string, fn: () => Promise<unknown>, message: string) => {
    setBusy(label);
    setError('');
    setNotice('');
    try {
      await fn();
      setNotice(message);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action refusée.');
    } finally {
      setBusy('');
    }
  };

  const prepareTransfer = async (event: React.FormEvent) => {
    event.preventDefault();
    setTransferError('');
    try {
      await financeApi.prepareTransfer({
        fromAccountCode: form.fromAccountCode,
        toAccountCode: form.toAccountCode,
        amount: Number(form.amount),
        motif: form.motif.trim(),
      });
      setTransferOpen(false);
      setForm({ ...form, amount: '', motif: '' });
      setNotice('Transfert préparé — en attente de validation.');
      await load();
    } catch (err) {
      setTransferError(err instanceof ApiError ? err.message : 'Préparation refusée (fonds insuffisants ?).');
    }
  };

  return (
    <>
      <FinancePageHead
        title="Trésorerie globale"
        subtitle="Soldes et mouvements des comptes bancaires, MTN Mobile Money, Airtel Money et caisse. Les soldes sont calculés à partir des écritures."
        actions={
          canTransfer ? (
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setTransferOpen(true)}>
              <Plus size={14} /> Préparer un transfert
            </button>
          ) : null
        }
      />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <FinanceBadges items={badges} ariaLabel="Soldes de trésorerie" />

      <FinanceFilters
        search={search}
        onSearch={setSearch}
        onApply={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
          setStatus('');
          setAccountFilter('');
          setMovementType('all');
          setPeriod('all');
        }}
        placeholder="Référence, compte, motif…"
      >
        <label className="cp-field">
          <span>Type de mouvement</span>
          <select className="cp-select" value={movementType} onChange={(event) => setMovementType(event.target.value)}>
            <option value="all">Tous les mouvements</option>
            <option value="transfer">Transfert interne</option>
          </select>
        </label>
        <label className="cp-field">
          <span>Compte financier</span>
          <select className="cp-select" value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)}>
            <option value="">Tous les comptes</option>
            {accounts.map((account) => (
              <option key={account.code} value={account.code}>{account.name}</option>
            ))}
          </select>
        </label>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Tous les statuts</option>
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>{statusLabel(option)}</option>
            ))}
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

      {loading ? <AgentSpinner label="Chargement de la trésorerie…" /> : null}

      {!loading ? (
        <section className="cp-card">
          <div className="cp-card__head">
            <div><h2>Comptes de trésorerie</h2><p>Soldes réels par compte et par moyen de paiement.</p></div>
          </div>
          <div className="cp-card__body">
            {accounts.length === 0 ? (
              <AgentEmpty title="Aucun compte accessible" hint="Les comptes sont ouverts par l’administration financière." />
            ) : (
              <div className="cp-table-wrap">
                <table className="cp-table">
                  <thead><tr><th>Compte</th><th>Code</th><th>Type</th><th>Solde</th></tr></thead>
                  <tbody>
                    {accounts.map((account) => (
                      <tr key={account.code}>
                        <td className="is-strong">{account.name}</td>
                        <td className="is-muted">{account.code}</td>
                        <td className="is-muted">{kindLabel(account.kind)}</td>
                        <td>{money(account.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      ) : null}

      {!loading && canTransfer ? (
        <section className="cp-card" style={{ marginTop: 16 }}>
          <div className="cp-card__head">
            <div><h2>Entrées et sorties entre comptes</h2><p>Dépôts, retraits et transferts internes avec leur statut d’exécution.</p></div>
            <button
              type="button"
              className="cp-btn cp-btn--secondary cp-btn--sm"
              disabled={visible.length === 0}
              onClick={() => visible.forEach(downloadTransfer)}
            >
              <Download size={14} /> Exporter
            </button>
          </div>
          <div className="cp-card__body">
            {transfers.length === 0 ? (
              <AgentEmpty title="Aucun mouvement" hint="Les transferts préparés apparaîtront ici." />
            ) : visible.length === 0 ? (
              <AgentNoResult />
            ) : (
              <div className="cp-table-wrap">
                <table className="cp-table ops-table">
                  <thead>
                    <tr>
                      <th>Référence</th>
                      <th>Date et heure</th>
                      <th>Type</th>
                      <th>Motif</th>
                      <th>Compte concerné</th>
                      <th>Moyen de paiement</th>
                      <th>Montant</th>
                      <th>Opérateur</th>
                      <th>Statut</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((transfer) => (
                      <tr key={transfer.publicId}>
                        <td className="is-strong" data-label="Référence">{transfer.publicId}</td>
                        <td className="is-muted" data-label="Date et heure">
                          {transfer.createdAt ? formatDateTime(transfer.createdAt) : '—'}
                        </td>
                        <td data-label="Type">Transfert interne</td>
                        <td className="is-muted" data-label="Motif">{text(transfer.motif)}</td>
                        <td data-label="Compte concerné">
                          {transfer.fromAccountCode} → {transfer.toAccountCode}
                        </td>
                        <td data-label="Moyen de paiement">{accountMeans(transfer.toAccountCode)}</td>
                        <td data-label="Montant">{money(transfer.amount)}</td>
                        <td className="is-muted" data-label="Opérateur">
                          {text(transfer.preparedByName ?? transfer.preparedByPublicId)}
                        </td>
                        <td data-label="Statut"><StatusPill status={transfer.status} label={statusLabel(transfer.status)} /></td>
                        <td data-label="Actions">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="cp-icon-btn"
                              title="Consulter le mouvement"
                              aria-label="Consulter le mouvement"
                              onClick={() => setDetail(transfer)}
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              type="button"
                              className="cp-icon-btn"
                              title="Télécharger le reçu du mouvement"
                              aria-label="Télécharger le reçu du mouvement"
                              onClick={() => downloadTransfer(transfer)}
                            >
                              <Download size={15} />
                            </button>
                            {transfer.status === 'pending_validation' ? (
                              <>
                                <button
                                  type="button"
                                  className="cp-btn cp-btn--primary cp-btn--sm"
                                  disabled={busy === transfer.publicId + 'approve'}
                                  onClick={() => void act(transfer.publicId + 'approve', () => financeApi.validateTransfer(transfer.publicId, 'approve'), 'Transfert approuvé.')}
                                >
                                  <CheckCircle2 size={14} /> Approuver
                                </button>
                                <button
                                  type="button"
                                  className="cp-btn cp-btn--danger cp-btn--sm"
                                  disabled={busy === transfer.publicId + 'reject'}
                                  onClick={() => void act(transfer.publicId + 'reject', () => financeApi.validateTransfer(transfer.publicId, 'reject', 'Non conforme'), 'Transfert rejeté.')}
                                >
                                  <XCircle size={14} /> Rejeter
                                </button>
                              </>
                            ) : null}
                            {transfer.status === 'approved' ? (
                              <button
                                type="button"
                                className="cp-btn cp-btn--primary cp-btn--sm"
                                disabled={busy === transfer.publicId + 'execute'}
                                onClick={() => void act(transfer.publicId + 'execute', () => financeApi.executeTransfer(transfer.publicId), 'Transfert exécuté.')}
                              >
                                <ArrowUpRight size={14} /> Exécuter
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      ) : null}

      {detail ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setDetail(null)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Détail du mouvement" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2>Mouvement {detail.publicId}</h2><small>{detail.createdAt ? formatDateTime(detail.createdAt) : ''}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setDetail(null)} aria-label="Fermer">×</button>
            </div>
            <div className="cp-modal__body">
              <ul className="kv-list">
                <li><span>Compte source</span><strong>{detail.fromAccountCode}</strong></li>
                <li><span>Compte destination</span><strong>{detail.toAccountCode}</strong></li>
                <li><span>Montant</span><strong>{money(detail.amount)}</strong></li>
                <li><span>Motif</span><strong>{text(detail.motif)}</strong></li>
                <li><span>Opérateur</span><strong>{text(detail.preparedByName ?? detail.preparedByPublicId)}</strong></li>
                <li><span>Statut</span><strong>{statusLabel(detail.status)}</strong></li>
              </ul>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => downloadTransfer(detail)}>
                <Download size={14} /> Télécharger le reçu
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {transferOpen ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setTransferOpen(false)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Préparer un transfert" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2><Landmark size={16} /> Préparer un transfert</h2><small>Dépôt ou retrait entre deux comptes de trésorerie.</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setTransferOpen(false)} aria-label="Fermer">×</button>
            </div>
            <div className="cp-modal__body">
              {transferError ? <div className="cp-alert cp-alert--error">{transferError}</div> : null}
              <form onSubmit={prepareTransfer}>
                <label className="cp-field">
                  <span>Compte source</span>
                  <select
                    className="cp-select"
                    value={form.fromAccountCode}
                    onChange={(event) => setForm({ ...form, fromAccountCode: event.target.value })}
                  >
                    {accounts.map((account) => (
                      <option key={account.code} value={account.code}>{account.name} — {money(account.balance)}</option>
                    ))}
                  </select>
                </label>
                <label className="cp-field">
                  <span>Compte destination</span>
                  <select
                    className="cp-select"
                    value={form.toAccountCode}
                    onChange={(event) => setForm({ ...form, toAccountCode: event.target.value })}
                  >
                    {accounts.map((account) => (
                      <option key={account.code} value={account.code}>{account.name} — {money(account.balance)}</option>
                    ))}
                  </select>
                </label>
                <label className="cp-field">
                  <span>Montant (FCFA)</span>
                  <input
                    className="cp-input"
                    type="number"
                    min={1}
                    value={form.amount}
                    onChange={(event) => setForm({ ...form, amount: event.target.value })}
                    required
                  />
                </label>
                <label className="cp-field">
                  <span>Motif</span>
                  <input
                    className="cp-input"
                    value={form.motif}
                    onChange={(event) => setForm({ ...form, motif: event.target.value })}
                    required
                  />
                </label>
                <p className="cp-hint">
                  <ArrowDownLeft size={13} style={{ verticalAlign: -2 }} /> Au-dessus du seuil de double validation, un second valideur distinct reste requis.
                </p>
                <button
                  type="submit"
                  className="cp-btn cp-btn--primary cp-btn--sm"
                  disabled={!form.amount || !form.motif.trim()}
                >
                  Préparer le transfert
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
