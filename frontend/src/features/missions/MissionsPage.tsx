// Missions -- ALL BUSINESS : liste des ordres, création d'ordre, tableau moderne,
// cartes conformes  la charte  Espace client all business .
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { missionsApi, providersApi, requestsApi, type MissionDetail, type RequestItem } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { ProviderMissionsPage } from '../prestataire/ProviderMissionsPage';
import { Alert, Badge, Button, DataTable, Empty, Input, Modal, PageHeader, Spinner } from '../../components/ui';
import { ExportActions } from '../../components/ui/ExportActions';
import { statusLabel, formatFcfa } from '../../common/format';

export function MissionsPage() {
  const { permissions, roles } = useAuth();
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
  const [commissionRate, setCommissionRate] = useState('5');
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [providers, setProviders] = useState<{ publicId: string; name: string }[]>([]);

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

  const loadOptions = useCallback(async () => {
    const [requestRes, providerRes] = await Promise.all([
      requestsApi.list({ page: 1, pageSize: 100 }).catch(() => [] as RequestItem[] | { items: RequestItem[] }),
      providersApi.list().catch(() => null),
    ]);
    const requestList = Array.isArray(requestRes) ? requestRes : requestRes.items ?? [];
    setRequests(requestList.filter((request) => !['closed', 'cancelled'].includes(request.status)));
    if (providerRes) {
      setProviders(
        (providerRes.items ?? []).map((provider) => ({
          publicId: String(provider.public_id),
          name:
            provider.business_name ||
            `${provider.first_name ?? ''} ${provider.last_name ?? ''}`.trim() ||
            String(provider.public_id),
        })),
      );
    }
  }, []);

  useEffect(() => {
    if (mayCreateOrder) void loadOptions();
  }, [mayCreateOrder, loadOptions]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    try {
      await missionsApi.create({
        requestPublicId: requestPublicId.trim(),
        providerPublicId: providerPublicId.trim(),
        amount: Number(amount),
        commissionRatePct: Number(commissionRate),
        ...(depositAmount ? { depositAmount: Number(depositAmount) } : {}),
      });
      setCreating(false);
      void load();
      void loadOptions();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : "L'ordre de mission a été refusé (R1/éligibilité).");
    }
  };

  if (roles.includes('provider')) return <ProviderMissionsPage />;
  if (loading) return <Spinner label="Chargement des missions…" />;

  return (
    <>
      <PageHeader
        title="Missions"
        subtitle="Ordres de mission versionnés, échéanciers, acompte et clôture (8)."
      />
      {mayCreateOrder ? <Button onClick={() => setCreating(true)}>+ Créer un ordre de mission</Button> : null}
      <ExportActions resource="missions" label="Exporter les missions" />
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
            { key: 'commission', header: 'Commission figé' },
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
          <label className="field">
            <span>Demande à transformer en mission</span>
            <select value={requestPublicId} onChange={(event) => setRequestPublicId(event.target.value)} required>
              <option value="">— Choisir une demande —</option>
              {requests.map((request) => (
                <option key={request.publicId} value={request.publicId}>
                  {request.reference} · {request.title} ({request.status})
                </option>
              ))}
            </select>
          </label>
          {requests.length === 0 ? (
            <p className="card-note">Aucune demande ouverte accessible. Vérifiez les filtres ou créez une demande.</p>
          ) : null}
          <label className="field">
            <span>Prestataire affecté</span>
            <select value={providerPublicId} onChange={(event) => setProviderPublicId(event.target.value)} required>
              <option value="">— Choisir un prestataire —</option>
              {providers.map((provider) => (
                <option key={provider.publicId} value={provider.publicId}>
                  {provider.name} ({provider.publicId})
                </option>
              ))}
            </select>
          </label>
          <p className="card-note" style={{ marginTop: -6 }}>
            Le prestataire doit avoir un dossier KYC validé (R1). L’annuaire affiche les profils disponibles.
          </p>
          <Input label="Montant mission (FCFA)" type="number" value={amount} onChange={setAmount} required />
          <label className="field">
            <span>Commission ALL BUSINESS (figée à la création — R3)</span>
            <select value={commissionRate} onChange={(event) => setCommissionRate(event.target.value)}>
              {[5, 10, 15, 20, 25, 30].map((rate) => (
                <option key={rate} value={rate}>{rate} %</option>
              ))}
            </select>
          </label>
          {amount && Number(amount) > 0 ? (
            <p className="card-note">
              Commission : <strong>{Math.floor((Number(amount) * Number(commissionRate)) / 100).toLocaleString('fr-FR')} FCFA</strong>
              {' · '}Net prestataire : <strong>{(Number(amount) - Math.floor((Number(amount) * Number(commissionRate)) / 100)).toLocaleString('fr-FR')} FCFA</strong>
            </p>
          ) : null}
          <Input label="Acompte requis personnalisé (FCFA, optionnel)" type="number" value={depositAmount} onChange={setDepositAmount} />
          <Button type="submit" disabled={!requestPublicId || !providerPublicId || !amount}>Créer l’ordre de mission</Button>
        </form>
      </Modal>
    </>
  );
}
