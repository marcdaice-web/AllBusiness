// Reversements -- ALL BUSINESS : préparation, double validation, paiement, Reçu.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { payoutsApi, type PayoutItem } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { ProviderEarningsPage } from '../prestataire/ProviderEarningsPage';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Spinner, DataTable } from '../../components/ui';
import { statusLabel, formatFcfa } from '../../common/format';
import { CommissionBaremeCard } from '../finance/finance-shared';

export function PayoutsPage() {
  const { can, hasAnyRole, roles } = useAuth();
  const [items, setItems] = useState<PayoutItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [form, setForm] = useState({ missionPublicId: '', method: 'mtn_momo', accountNumber: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await payoutsApi.list();
      const list = Array.isArray(res) ? res : res.items;
      setItems(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setError('');
    try {
      await fn();
      setError(ok);
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action refusée.');
    }
  };

  const prepare = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    try {
      await payoutsApi.prepare({
        missionPublicId: form.missionPublicId.trim(),
        method: form.method,
        ...(form.accountNumber ? { accountNumber: form.accountNumber.trim() } : {}),
      });
      setCreating(false);
      void load();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Préparation refuse (mission pas terminé, reversement dj pay...).');
    }
  };

  if (roles.includes('provider')) return <ProviderEarningsPage />;
  if (loading) return <Spinner label="Chargement des reversements…" />;

  return (
    <>
      <PageHeader
        title="Reversements prestataires"
        subtitle="Montant d = encaissements CONFIRMÉS  commissions 5 %  remboursements."
      />
      {can('payout.prepare') ? <Button onClick={() => setCreating(true)}>+ Préparer un reversement</Button> : null}
      {error ? <Alert kind="success">{error}</Alert> : null}

      {items.length === 0 ? (
        <Empty>Aucun reversement  l'écran.</Empty>
      ) : (
        <DataTable
          columns={[
            { key: 'id', header: 'Référence' },
            { key: 'mission', header: 'Mission' },
            { key: 'amount', header: 'Montant dû' },
            { key: 'method', header: 'Moyen' },
            { key: 'status', header: 'Statut' },
            { key: 'receipt', header: 'Reçu' },
            { key: 'a', header: 'Actions' },
          ]}
          rows={items.map((p) => [
            p.publicId,
            p.missionPublicId,
            <span className="money">{formatFcfa(p.amount)}</span>,
            p.method,
            <Badge status={p.status} label={statusLabel('payout', p.status)} />,
            p.receiptReference ?? '—',
            <span>
              {p.status === 'pending_validation' && can('payout.validate') ? (
                <>
                  <Button onClick={() => void act(() => payoutsApi.validate(p.publicId, 'approve'), 'Reversement approuvé (R4).')}>Approuver</Button>
                  <Button variant="danger" onClick={() => void act(() => payoutsApi.validate(p.publicId, 'reject', 'Rejet demandé par le valideur'), 'Reversement rejeté.')}>Rejeter</Button>
                </>
              ) : null}
              {p.status === 'approved' && can('payout.prepare') ? (
                <Button onClick={() => void act(() => payoutsApi.pay(p.publicId), 'Reversement payé — reçu émis.')}>Marquer payé</Button>
              ) : null}
              {p.status === 'approved' && can('payout.prepare') ? (
                <Button variant="danger" onClick={() => void act(() => payoutsApi.fail(p.publicId, "Envoi Mobile Money impossible"), 'Échec tracé.')}>Échec</Button>
              ) : null}
            </span>,
          ])}
        />
      )}

      <Modal open={creating} title="Préparer un reversement" onClose={() => setCreating(false)}>
        {createError ? <Alert kind="error">{createError}</Alert> : null}
        <form onSubmit={prepare}>
          <Input label="Public ID de la mission" value={form.missionPublicId} onChange={(v) => setForm({ ...form, missionPublicId: v })} required />
          <Input label="Numéro Mobile Money du prestataire" value={form.accountNumber} onChange={(v) => setForm({ ...form, accountNumber: v })} />
          <select className="field" onChange={(e) => setForm({ ...form, method: e.target.value })} defaultValue={form.method}>
            <option value="mtn_momo">MTN Mobile Money</option>
            <option value="airtel_money">Airtel Money</option>
            <option value="bank_transfer">Virement</option>
          </select>
          <Button type="submit" disabled={!form.missionPublicId}>Préparer</Button>
        </form>
      </Modal>
      {items.some((p) => p.status === 'pending_validation') ? (
        <p className="card-note">Un montant ≥ seuil exige un valideur DIFFÉRENT du préparateur (R4) — l'attente apparaît dans la statut.</p>
      ) : null}

      {hasAnyRole('provider') ? (
        <CommissionBaremeCard
          category="prestataires"
          title="Commission — barème des prestataires"
          subtitle="Taux et tranches de commission qui vous sont applicables, mis à jour par le responsable financier."
        />
      ) : null}
    </>
  );
}
