// Paiements -- ALL BUSINESS : liste, enregistrement, confirmation, double
// validation, tableau moderne, cartes conformes  la charte  Espace client all business .
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { paymentsApi, type PaymentItem } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Select, Spinner, DataTable } from '../../components/ui';
import { ExportActions } from '../../components/ui/ExportActions';
import { statusLabel, PAYMENT_METHOD_LABELS, formatDateTime, formatFcfa } from '../../common/format';

const METHODS = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }));

export function PaymentsPage() {
  const { can } = useAuth();
  // Portée « all » pour les acteurs habilités (agent financier, responsable des
  // opérations, administrateur) : sans elle l'API ne renvoie que les paiements
  // qu'ils ont eux-mêmes enregistrés et la liste paraît vide.
  const seeAll = can('payment.view_all', 'audit.view');
  const [items, setItems] = useState<PaymentItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [form, setForm] = useState({ missionPublicId: '', scheduleId: '', amount: '', method: 'mtn_momo', externalReference: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await paymentsApi.list(seeAll ? { scope: 'all', pageSize: 100 } : undefined);
      const list = Array.isArray(res) ? res : res.items;
      setItems(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setLoading(false);
    }
  }, [seeAll]);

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

  const register = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    try {
      await paymentsApi.register({
        missionPublicId: form.missionPublicId.trim(),
        ...(form.scheduleId ? { scheduleId: Number(form.scheduleId) } : {}),
        amount: Number(form.amount),
        method: form.method,
        externalReference: form.externalReference.trim(),
      });
      setCreating(false);
      setError('');
      void load();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Enregistrement refusé (référence externe déjà présente ?).');
    }
  };

  if (loading) return <Spinner label="Chargement des paiements…" />;

  return (
    <>
      <PageHeader
        title="Paiements"
        subtitle="Enregistrement, confirmation manuelle et double validation des montants  seuil (R4)."
      />
      <Button onClick={() => setCreating(true)}>+ Enregistrer un paiement</Button>
      <ExportActions resource="payments" label="Exporter les paiements" />
      {error ? <Alert kind="success">{error}</Alert> : null}

      {items.length === 0 ? (
        <Empty>Aucun paiement affiché pour vos habilitations.</Empty>
      ) : (
        <DataTable
          columns={[
            { key: 'id', header: 'Référence' },
            { key: 'amount', header: 'Montant' },
            { key: 'method', header: 'Moyen' },
            { key: 'ext', header: 'Réf. externe' },
            { key: 'status', header: 'Statut' },
            { key: 'dual', header: '2ᵉ validation' },
            { key: 'receipt', header: 'Reçu' },
            { key: 'a', header: 'Actions' },
          ]}
          rows={items.map((p) => [
            p.publicId,
            <span className="money">{formatFcfa(p.amount)}</span>,
            PAYMENT_METHOD_LABELS[p.method] ?? p.method,
            p.externalReference ?? '—',
            <Badge status={p.status} label={statusLabel('payment', p.status)} />,
            p.requiresDualValidation ? (p.status === 'confirmed' ? 'OK' : 'requise') : '—',
            p.receiptReference ?? '—',
            <span>
              {['pending'].includes(p.status) && can('payment.validate') ? (
                <>
                  <Button onClick={() => void act(() => paymentsApi.validate(p.publicId, 'approve'), 'Opération approuvée (R4).')}>Approuver</Button>
                  <Button variant="danger" onClick={() => void act(() => paymentsApi.validate(p.publicId, 'reject', 'Rejet demandé par le valideur'), 'Opération rejetée.')}>Rejeter</Button>
                </>
              ) : null}
              {['initiated', 'pending'].includes(p.status) && can('payment.confirm') ? (
                <Button onClick={() => void act(() => paymentsApi.confirm(p.publicId), 'Paiement confirmé — écritures + commission + reçu émis (R10).')}>Confirmer</Button>
              ) : null}
              {['initiated', 'pending'].includes(p.status) && can('payment.confirm') ? (
                <Button variant="danger" onClick={() => void act(() => paymentsApi.fail(p.publicId, 'Échec constaté par un agent financier'), 'Échec enregistré — jamais comptabilisé.')}>Échec</Button>
              ) : null}
            </span>,
          ])}
        />
      )}

      <Modal open={creating} title="Enregistrer un paiement" onClose={() => setCreating(false)}>
        {createError ? <Alert kind="error">{createError}</Alert> : null}
        <form onSubmit={register}>
          <Input label="Public ID de la mission" value={form.missionPublicId} onChange={(v) => setForm({ ...form, missionPublicId: v })} />
          <Input label="ID de l'échéance (optionnel)" type="number" value={form.scheduleId} onChange={(v) => setForm({ ...form, scheduleId: v })} />
          <Input label="Montant (FCFA)" type="number" value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} required />
          <Select label="Moyen de paiement" value={form.method as never} onChange={(v) => setForm({ ...form, method: v })} options={METHODS} />
          <Input label="Référence externe (UNIQUE — R5)" value={form.externalReference} onChange={(v) => setForm({ ...form, externalReference: v })} required />
          <p className="card-note">Une référence externe ne peut jamais être enregistrée deux fois (R5). La capture d'écran seule ne suffit pas à confirmer.</p>
          <Button type="submit" disabled={!form.amount || !form.externalReference}>Enregistrer</Button>
        </form>
      </Modal>
    </>
  );
}
