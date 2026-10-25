// Missions : liste et création d'ordre de mission (responsable des opérations).
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { missionsApi, type MissionDetail } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, DataTable, Empty, Input, Modal, PageHeader, Spinner } from '../../components/ui';
import { statusLabel, formatFcfa } from '../../common/format';

export function MissionsPage() {
  const { permissions } = useAuth();
  const mayCreateOrder = permissions.includes('mission.create_order');
  const [items, setItems] = useState<MissionDetail[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [requestPublicId, setRequestPublicId] = useState('');
  const [providerPublicId, setProviderPublicId] = useState('');
  const [amount, setAmount] = useState('');
  const [depositAmount, setDepositAmount] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await missionsApi.list();
      setItems(Array.isArray(res) ? res : res.items);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    try {
      await missionsApi.create({
        requestPublicId: requestPublicId.trim(),
        providerPublicId: providerPublicId.trim(),
        amount: Number(amount),
        ...(depositAmount ? { depositAmount: Number(depositAmount) } : {}),
      });
      setCreating(false);
      void load();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : "L'ordre de mission a été refusé (R1/éligibilité).");
    }
  };

  if (loading) return <Spinner label="Chargement des missions…" />;

  return (
    <>
      <PageHeader title="Missions" subtitle="Ordre de mission versionné, échéanciers, acompte et clôture (§8)." />
      {mayCreateOrder ? <Button onClick={() => setCreating(true)}>+ Créer un ordre de mission</Button> : null}
      {error ? <Alert kind="error">{error}</Alert> : null}
      {items.length === 0 ? (
        <Empty>Aucune mission à afficher pour vos habilitations.</Empty>
      ) : (
        <DataTable
          columns={[
            { key: 'id', header: 'Référence' },
            { key: 'status', header: 'Statut' },
            { key: 'amount', header: 'Montant' },
            { key: 'deposit', header: 'Acompte requis' },
            { key: 'commission', header: 'Commission figée' },
            { key: 'a', header: 'Détail' },
          ]}
          rows={items.map((m) => [
            m.publicId,
            <Badge status={m.status} label={statusLabel('mission', m.status)} />,
            <span className="money">{formatFcfa(m.amount)}</span>,
            <span className="money">{formatFcfa(m.depositAmount)}</span>,
            `${m.commissionRatePct} %`,
            <Link to={`/missions/${m.publicId}`}><button type="button" className="btn btn--secondary">Ouvrir</button></Link>,
          ])}
        />
      )}
      <Modal open={creating} title="Créer un ordre de mission" onClose={() => setCreating(false)}>
        {createError ? <Alert kind="error">{createError}</Alert> : null}
        <form onSubmit={create}>
          <Input label="Référence de la demande (REQ-2026-…)" value={requestPublicId} onChange={setRequestPublicId} required />
          <Input label="Public ID du prestataire (U-…)" value={providerPublicId} onChange={setProviderPublicId} required />
          <Input label="Montant mission (FCFA)" type="number" value={amount} onChange={setAmount} required />
          <Input label="Acompte requis personnalisé (FCFA, optionnel)" type="number" value={depositAmount} onChange={setDepositAmount} />
          <p>Dans une mission le taux par défaut est 5 % et il est FIGÉ à la création (R3).</p>
          <Button type="submit" disabled={!requestPublicId || !providerPublicId || !amount}>Créer</Button>
        </form>
      </Modal>
    </>
  );
}
