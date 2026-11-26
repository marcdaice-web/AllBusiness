// Finance -- ALL BUSINESS : trésorerie, dépôts/retraits, double validation, rapprochement.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { financeApi, type JournalItem, type TreasuryAccount } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Spinner, DataTable, Select } from '../../components/ui';
import { ExportActions } from '../../components/ui/ExportActions';
import { formatDateTime, formatFcfa } from '../../common/format';

interface Transfer {
  publicId: string;
  fromAccountCode: string;
  toAccountCode: string;
  amount: number;
  motif?: string;
  status: string;
  needsValidation?: boolean;
  createdAt?: string;
}

export function FinancePage() {
  const { can } = useAuth();
  const [treasury, setTreasury] = useState<TreasuryAccount[]>([]);
  const [journal, setJournal] = useState<JournalItem[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [recons, setRecons] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(true);

  const [transferOpen, setTransferOpen] = useState(false);
  const [tForm, setTForm] = useState({ fromAccountCode: 'BANK', toAccountCode: 'CASH', amount: '', motif: '' });
  const [reconOpen, setReconOpen] = useState(false);
  const [rForm, setRForm] = useState({ accountCode: 'CASH', observedBalance: '', observations: '' });
  const [modalError, setModalError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const tasks: Promise<unknown>[] = [
        financeApi.treasury().then((a) => setTreasury(a || [])).catch(() => setTreasury([])),
        financeApi.journal({ pageSize: 50 }).then((j) => setJournal(Array.isArray(j) ? j : (j as { items: JournalItem[] }).items ?? [])).catch(() => setJournal([])),
      ];
      if (can('finance.transfer')) {
        tasks.push(financeApi.transfers().then((t) => setTransfers((Array.isArray(t) ? t : []) as unknown as Transfer[])).catch(() => setTransfers([])));
      }
      if (can('finance.reconcile')) {
        tasks.push(financeApi.reconciliations().then((r) => setRecons((Array.isArray(r) ? r : []) as Record<string, unknown>[])).catch(() => setRecons([])));
      }
      await Promise.all(tasks);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Données financières indisponibles.');
    } finally {
      setLoading(false);
    }
  }, [can]);

  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setError('');
    setInfo('');
    try {
      await fn();
      setInfo(ok);
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action refusée.');
    }
  };

  const prepareTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');
    try {
      await financeApi.prepareTransfer({
        fromAccountCode: tForm.fromAccountCode,
        toAccountCode: tForm.toAccountCode,
        amount: Number(tForm.amount),
        motif: tForm.motif.trim(),
      });
      setTransferOpen(false);
      void load();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Préparation refusée (fonds insuffisants ?).');
    }
  };

  if (loading) return <Spinner label="Chargement de la finance…" />;

  return (
    <>
      <PageHeader
        title="Finance & trésorerie"
        subtitle="Journal équilibré débit/crédit, écritures immuables (triggers MySQL), écarts conservés (R6)."
      />
      <ExportActions resource="journal" label="Exporter le journal" />
      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      <section className="card">
        <h2>Comptes de trésorerie</h2>
        {treasury.length === 0 ? <Empty>Aucun compte accessible.</Empty> : (
          <ul className="kv-list">
            {treasury.map((a) => (
              <li key={a.code}><span>{a.name} ({a.code})</span><strong className="money">{formatFcfa(a.balance)}</strong></li>
            ))}
          </ul>
        )}
      </section>

      {can('finance.transfer') ? (
        <section className="card">
          <h2>Dépôts / retraits</h2>
          <Button onClick={() => setTransferOpen(true)}>+ Préparer un transfert</Button>
          {transfers.length === 0 ? <Empty>Aucun transfert.</Empty> : (
            <ul className="plain-list">
              {transfers.map((t) => (
                <li key={t.publicId}>
                  <strong className="money">{formatFcfa(t.amount)}</strong>
                  <span> {t.fromAccountCode} → {t.toAccountCode} — « {t.motif || 'sans motif'} »</span>
                  <Badge status={t.status === 'pending_validation' ? 'pending' : t.status === 'executed' ? 'confirmed' : t.status} label={t.status} />
                  {t.status === 'pending_validation' ? (
                    <span>
                      <Button onClick={() => void act(() => financeApi.validateTransfer(t.publicId, 'approve'), 'Transfert approuvé (R4).')}>Approuver</Button>
                      <Button variant="danger" onClick={() => void act(() => financeApi.validateTransfer(t.publicId, 'reject', 'Objet non conforme'), 'Transfert rejeté.')}>Rejeter</Button>
                    </span>
                  ) : null}
                  {t.status === 'approved' ? (
                    <Button onClick={() => void act(() => financeApi.executeTransfer(t.publicId), 'Transfert exécuté — écritures équilibrées (§12.6).')}>Exécuter</Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {can('finance.reconcile') ? (
        <section className="card">
          <h2>Rapprochements</h2>
          <Button onClick={() => setReconOpen(true)}>+ Enregistrer un rapprochement</Button>
          {recons.length === 0 ? <Empty>Aucun rapprochement.</Empty> : (
            <ul className="plain-list">
              {recons.map((r, i) => (
                <li key={i}>
                  <strong>{String((r as Record<string, unknown>).accountCode ?? '')}</strong>
                  <span> Écart : <strong className="money">{formatFcfa(Number((r as Record<string, unknown>).difference ?? 0))}</strong></span>
                  <small>{formatDateTime(String((r as Record<string, unknown>).createdAt ?? ''))}</small>
                </li>
              ))}
            </ul>
          )}
          <p className="card-note">Chaque écart est CONSERVÉ et expliqué, jamais effacé (§12.7).</p>
        </section>
      ) : null}

      <section className="card">
        <h2>Journal des écritures</h2>
        {journal.length === 0 ? <Empty>Aucune écriture visible.</Empty> : (
          <DataTable
            columns={[
              { key: 'ref', header: 'Référence' },
              { key: 'date', header: 'Date' },
              { key: 'desc', header: 'Description' },
              { key: 'source', header: 'Origine' },
              { key: 'debit', header: 'Total débit' },
              { key: 'credit', header: 'Total crédit' },
            ]}
            rows={journal.map((e) => [
              e.reference,
              formatDateTime(e.entryDate),
              e.description,
              <Badge status="neutral" label={e.sourceType} />,
              <span className="money">{formatFcfa(e.totalDebit)}</span>,
              <span className="money">{formatFcfa(e.totalCredit)}</span>,
            ])}
          />
        )}
      </section>

      <Modal open={transferOpen} title="Dépôt / retrait entre comptes" onClose={() => setTransferOpen(false)}>
        {modalError ? <Alert kind="error">{modalError}</Alert> : null}
        <form onSubmit={prepareTransfer}>
          <Select label="Compte source" value={tForm.fromAccountCode} onChange={(v) => setTForm({ ...tForm, fromAccountCode: v })} options={treasury.map((a) => ({ value: a.code, label: a.name }))} />
          <Select label="Compte destination" value={tForm.toAccountCode} onChange={(v) => setTForm({ ...tForm, toAccountCode: v })} options={treasury.map((a) => ({ value: a.code, label: a.name }))} />
          <Input label="Montant (FCFA)" type="number" value={tForm.amount} onChange={(v) => setTForm({ ...tForm, amount: v })} required />
          <Input label="Motif" value={tForm.motif} onChange={(v) => setTForm({ ...tForm, motif: v })} required />
          <p className="card-note">Au-dessus du seuil (500 000 FCFA par défaut), un valideur distinct est requis (R4).</p>
          <Button type="submit" disabled={!tForm.amount}>Préparer</Button>
        </form>
      </Modal>

      <Modal open={reconOpen} title="Rapprochement de caisse" onClose={() => setReconOpen(false)}>
        {modalError ? <Alert kind="error">{modalError}</Alert> : null}
        <Select label="Compte à ajuster" value={rForm.accountCode} onChange={(v) => setRForm({ ...rForm, accountCode: v })} options={treasury.map((a) => ({ value: a.code, label: a.name }))} />
        <Input label="Solde constaté (FCFA)" type="number" value={rForm.observedBalance} onChange={(v) => setRForm({ ...rForm, observedBalance: v })} required />
        <Input label="Observations" value={rForm.observations} onChange={(v) => setRForm({ ...rForm, observations: v })} required />
        <Button type="button" onClick={() => void act(async () => {
          const target = treasury.find((a) => a.code === rForm.accountCode);
          const observed = Number(rForm.observedBalance || target?.balance || 0);
          try {
            await financeApi.reconcile({ accountCode: rForm.accountCode, observedBalance: observed, observations: rForm.observations });
            setReconOpen(false);
          } catch (err) {
            setModalError(err instanceof ApiError ? err.message : 'Rapprochement refusé.');
          }
        }, 'Rapprochement Enregistré -- la Écart est conservé.')}>Enregistrer</Button>
      </Modal>
    </>
  );
}
