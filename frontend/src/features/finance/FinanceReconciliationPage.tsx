// Soldes et rapprochement — comparaison des opérations internes avec les relevés
// bancaires et Mobile Money, détection et justification des écarts, puis
// enregistrement du rapprochement. L'écart est conservé et expliqué : il n'est
// jamais effacé. Le journal des écritures reste consultable en appui.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Eye, FileText, Plus, Scale, Upload } from 'lucide-react';
import { ApiError } from '../../api/client';
import { financeApi, type TreasuryAccount } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDateTime } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentSpinner, StatusPill } from '../agent-centre-appel/agent-ui';
import { ExportActions } from '../../components/ui/ExportActions';
import {
  FinanceBadges,
  FinanceFilters,
  FinancePageHead,
  journalRows,
  money,
  text,
  type FinanceBadgeItem,
  type FinanceJournalRow,
} from './finance-shared';
import '../../features/operations-manager/operations-manager.css';

interface Reconciliation {
  id?: number;
  accountCode: string;
  theoreticalBalance: number;
  observedBalance: number;
  difference: number;
  observations?: string;
  reconciledAt?: string;
  reconciledBy?: string;
}

function toReconciliation(row: Record<string, unknown>): Reconciliation {
  return {
    id: row.id !== undefined ? Number(row.id) : undefined,
    accountCode: String(row.accountCode ?? row.account_code ?? '—'),
    theoreticalBalance: Number(row.theoreticalBalance ?? row.theoretical_balance ?? 0),
    observedBalance: Number(row.observedBalance ?? row.observed_balance ?? 0),
    difference: Number(row.difference ?? 0),
    observations: row.observations ? String(row.observations) : undefined,
    reconciledAt: row.reconciledAt
      ? String(row.reconciledAt)
      : row.reconciled_at
        ? String(row.reconciled_at)
        : undefined,
    reconciledBy: row.reconciledByPublicId
      ? String(row.reconciledByPublicId)
      : row.reconciled_by_public_id
        ? String(row.reconciled_by_public_id)
        : undefined,
  };
}

export function FinanceReconciliationPage() {
  const { can } = useAuth();
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([]);
  const [reconciliations, setReconciliations] = useState<Reconciliation[]>([]);
  const [journal, setJournal] = useState<FinanceJournalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [gap, setGap] = useState('all');
  const [accountFilter, setAccountFilter] = useState('');
  const [period, setPeriod] = useState('all');
  const [detail, setDetail] = useState<Reconciliation | null>(null);

  const [open, setOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ accountCode: '', observedBalance: '', observations: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [accountRes, reconRes, journalRes] = await Promise.all([
        financeApi.treasury().catch(() => []),
        can('finance.reconcile') ? financeApi.reconciliations().catch(() => []) : Promise.resolve([]),
        financeApi.journal({ pageSize: 100 }).catch(() => null),
      ]);
      const accountList = Array.isArray(accountRes) ? accountRes : [];
      setAccounts(accountList);
      setReconciliations(Array.isArray(reconRes) ? reconRes.map(toReconciliation) : []);
      setJournal(journalRows(journalRes));
      setForm((current) => ({ ...current, accountCode: current.accountCode || accountList[0]?.code || '' }));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Rapprochements indisponibles.');
    } finally {
      setLoading(false);
    }
  }, [can]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  const cutoff = useMemo(() => {
    if (period === 'all') return null;
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (Number(period) - 1));
    return date;
  }, [period]);

  const visible = useMemo(() => {
    const needle = appliedSearch.trim().toLowerCase();
    return reconciliations.filter((row) => {
      if (accountFilter && row.accountCode !== accountFilter) return false;
      if (gap === 'open' && row.difference === 0) return false;
      if (gap === 'balanced' && row.difference !== 0) return false;
      if (cutoff && row.reconciledAt && new Date(row.reconciledAt) < cutoff) return false;
      if (!needle) return true;
      return `${row.accountCode} ${row.observations ?? ''} ${row.reconciledBy ?? ''}`.toLowerCase().includes(needle);
    });
  }, [reconciliations, accountFilter, gap, cutoff, appliedSearch]);

  const gapCount = reconciliations.filter((row) => row.difference !== 0).length;
  const gapTotal = reconciliations.reduce((sum, row) => sum + Math.abs(row.difference), 0);

  const reconciledAccounts = new Set(reconciliations.map((row) => row.accountCode));
  const accountsToReconcile = accounts.filter((account) => !reconciledAccounts.has(account.code)).length;

  const badges: FinanceBadgeItem[] = [
    { key: 'accounts', label: 'Comptes à rapprocher', value: accountsToReconcile, tone: accountsToReconcile > 0 ? 'warning' : 'success' },
    { key: 'operations', label: 'Opérations non rapprochées', value: journal.length, tone: 'info' },
    { key: 'gaps', label: 'Écarts détectés', value: gapCount, tone: gapCount > 0 ? 'danger' : 'success' },
    { key: 'validated', label: 'Rapprochements validés', value: reconciliations.length - gapCount, tone: 'success' },
  ];
  void gapTotal;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    try {
      const result = await financeApi.reconcile({
        accountCode: form.accountCode,
        observedBalance: Number(form.observedBalance),
        observations: form.observations.trim(),
      });
      setOpen(false);
      setForm({ ...form, observedBalance: '', observations: '' });
      setNotice(`Rapprochement enregistré — écart conservé : ${money(result?.difference ?? 0)}.`);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Rapprochement refusé.');
    }
  };

  return (
    <>
      <FinancePageHead
        title="Soldes et rapprochement"
        subtitle="Comparaison des opérations internes avec les relevés bancaires et Mobile Money. Chaque écart est détecté, justifié et conservé."
        actions={
          can('finance.reconcile') ? (
            <>
              <label className="cp-btn cp-btn--secondary cp-btn--sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> Importer un relevé
                <input
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    void file.text().then((content) => {
                      const numbers = content.match(/-?\d+(?:[.,]\d+)?/g) ?? [];
                      const last = numbers[numbers.length - 1];
                      setForm((current) => ({
                        ...current,
                        observedBalance: last ? last.replace(/[.,].*$/, '') : current.observedBalance,
                        observations: current.observations || `Relevé importé : ${file.name}`,
                      }));
                      setOpen(true);
                    });
                    event.target.value = '';
                  }}
                />
              </label>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setOpen(true)}>
                <Plus size={14} /> Enregistrer un rapprochement
              </button>
            </>
          ) : null
        }
      />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <FinanceBadges
        items={badges}
        active={gap === 'open' ? 'gaps' : undefined}
        onSelect={(key) => {
          if (key === 'gaps') setGap(gap === 'open' ? 'all' : 'open');
        }}
        ariaLabel="Indicateurs de rapprochement"
      />

      <FinanceFilters
        search={search}
        onSearch={setSearch}
        onApply={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
          setGap('all');
          setAccountFilter('');
          setPeriod('all');
        }}
        placeholder="Compte, observation, auteur du rapprochement…"
      >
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
          <select className="cp-select" value={gap} onChange={(event) => setGap(event.target.value)}>
            <option value="all">Tous les rapprochements</option>
            <option value="open">Avec écart</option>
            <option value="balanced">Sans écart</option>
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

      {loading ? <AgentSpinner label="Chargement des rapprochements…" /> : null}

      {!loading ? (
        <section className="cp-card">
          <div className="cp-card__head">
            <div><h2>Rapprochements</h2><p>Solde théorique, solde constaté, écart et justification.</p></div>
          </div>
          <div className="cp-card__body">
            {reconciliations.length === 0 ? (
              <AgentEmpty title="Aucun rapprochement" hint="Enregistrez un rapprochement avec le solde constaté de votre relevé." />
            ) : visible.length === 0 ? (
              <AgentNoResult />
            ) : (
              <div className="cp-table-wrap">
                <table className="cp-table ops-table">
                  <thead>
                    <tr>
                      <th>Référence de l’opération</th>
                      <th>Compte concerné</th>
                      <th>Date</th>
                      <th>Montant enregistré</th>
                      <th>Montant du relevé</th>
                      <th>Écart constaté</th>
                      <th>Justification</th>
                      <th>Statut</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((row, index) => (
                      <tr key={`${row.id ?? row.accountCode}-${row.reconciledAt ?? index}`}>
                        <td className="is-strong" data-label="Référence de l’opération">
                          {row.id ? `RAP-${String(row.id).padStart(5, '0')}` : row.accountCode}
                        </td>
                        <td data-label="Compte concerné">{row.accountCode}</td>
                        <td className="is-muted" data-label="Date">{row.reconciledAt ? formatDateTime(row.reconciledAt) : '—'}</td>
                        <td data-label="Montant enregistré">{money(row.theoreticalBalance)}</td>
                        <td data-label="Montant du relevé">{money(row.observedBalance)}</td>
                        <td data-label="Écart constaté">
                          <span className={row.difference !== 0 ? 'money' : ''}>
                            {row.difference !== 0 ? <AlertTriangle size={13} style={{ verticalAlign: -2, marginRight: 4 }} /> : null}
                            {money(row.difference)}
                          </span>
                        </td>
                        <td className="is-muted fin-cell-clip" data-label="Justification">{text(row.observations)}</td>
                        <td data-label="Statut">
                          <StatusPill
                            status={row.difference === 0 ? 'resolved' : 'open'}
                            label={row.difference === 0 ? 'Rapprochement validé' : 'Écart justifié'}
                          />
                        </td>
                        <td data-label="Actions">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="cp-icon-btn"
                              title="Consulter le rapprochement"
                              aria-label="Consulter le rapprochement"
                              onClick={() => setDetail(row)}
                            >
                              <Eye size={15} />
                            </button>
                            {row.difference !== 0 && can('finance.reconcile') ? (
                              <button
                                type="button"
                                className="cp-btn cp-btn--secondary cp-btn--sm"
                                onClick={() => {
                                  setForm((current) => ({ ...current, accountCode: row.accountCode }));
                                  setOpen(true);
                                }}
                              >
                                <Scale size={14} /> Justifier l’écart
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

      {!loading ? (
        <section className="cp-card" style={{ marginTop: 16 }}>
          <div className="cp-card__head">
            <div><h2>Journal des écritures</h2><p>Écritures internes utilisées pour la comparaison, équilibrées débit/crédit.</p></div>
            <ExportActions resource="journal" label="Exporter le journal" />
          </div>
          <div className="cp-card__body">
            {journal.length === 0 ? (
              <AgentEmpty title="Aucune écriture" hint="Les écritures apparaissent dès le premier encaissement." />
            ) : (
              <div className="cp-table-wrap">
                <table className="cp-table">
                  <thead><tr><th>Référence</th><th>Date</th><th>Description</th><th>Origine</th><th>Débit</th><th>Crédit</th></tr></thead>
                  <tbody>
                    {journal.map((entry) => (
                      <tr key={entry.reference}>
                        <td className="is-strong">{entry.reference}</td>
                        <td className="is-muted">{formatDateTime(entry.entryDate)}</td>
                        <td>{entry.description}</td>
                        <td><StatusPill status="neutral" label={entry.sourceType} /></td>
                        <td>{money(entry.totalDebit)}</td>
                        <td>{money(entry.totalCredit)}</td>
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
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Détail du rapprochement" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2><Scale size={16} /> Rapprochement {detail.accountCode}</h2><small>{detail.reconciledAt ? formatDateTime(detail.reconciledAt) : ''}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setDetail(null)} aria-label="Fermer">×</button>
            </div>
            <div className="cp-modal__body">
              <ul className="kv-list">
                <li><span>Compte</span><strong>{detail.accountCode}</strong></li>
                <li><span>Solde théorique</span><strong>{money(detail.theoreticalBalance)}</strong></li>
                <li><span>Solde constaté</span><strong>{money(detail.observedBalance)}</strong></li>
                <li><span>Écart</span><strong>{money(detail.difference)}</strong></li>
                <li><span>Justification</span><strong>{text(detail.observations)}</strong></li>
                <li><span>Enregistré par</span><strong>{text(detail.reconciledBy)}</strong></li>
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      {open ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setOpen(false)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Enregistrer un rapprochement" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2><FileText size={16} /> Enregistrer un rapprochement</h2><small>Le solde constaté provient du relevé bancaire ou Mobile Money.</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setOpen(false)} aria-label="Fermer">×</button>
            </div>
            <div className="cp-modal__body">
              {formError ? <div className="cp-alert cp-alert--error">{formError}</div> : null}
              <form onSubmit={save}>
                <label className="cp-field">
                  <span>Compte à rapprocher</span>
                  <select
                    className="cp-select"
                    value={form.accountCode}
                    onChange={(event) => setForm({ ...form, accountCode: event.target.value })}
                    required
                  >
                    {accounts.map((account) => (
                      <option key={account.code} value={account.code}>{account.name} — {money(account.balance)}</option>
                    ))}
                  </select>
                </label>
                <label className="cp-field">
                  <span>Solde constaté (FCFA)</span>
                  <input
                    className="cp-input"
                    type="number"
                    value={form.observedBalance}
                    onChange={(event) => setForm({ ...form, observedBalance: event.target.value })}
                    required
                  />
                </label>
                <label className="cp-field">
                  <span>Justification de l’écart</span>
                  <textarea
                    className="cp-input"
                    rows={3}
                    value={form.observations}
                    onChange={(event) => setForm({ ...form, observations: event.target.value })}
                    placeholder="Frais bancaires non comptabilisés, dépôt en transit, erreur d’imputation…"
                    required
                  />
                </label>
                <button type="submit" className="cp-btn cp-btn--primary cp-btn--sm" disabled={!form.observedBalance || !form.observations.trim()}>
                  Enregistrer le rapprochement
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
