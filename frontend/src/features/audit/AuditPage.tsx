// Journal d'audit (4.13/4.16) -- lecture seule, aucune modification possible.
// L'auditeur, la direction et l'administration y contrlent les actions sensibles.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { auditApi, type AuditItem } from '../../api/endpoints';
import { Alert, Badge, DataTable, Empty, Input, PageHeader, Select, Spinner } from '../../components/ui';
import { ExportActions } from '../../components/ui/ExportActions';
import { formatDateTime } from '../../common/format';

const ACTIONS = [
  { value: '', label: 'Toutes les actions' },
  { value: 'settings.update', label: 'Modification de paramètre' },
  { value: 'receipt.cancel', label: 'Annulation de Reçu' },
  { value: 'kyc.decision', label: 'Décision KYC' },
  { value: 'payment.webhook_rejected', label: 'Notification opérateur rejetée' },
  { value: 'users.status_update', label: 'Suspension / réactivation de compte' },
];

function auditTone(action: string): string {
  if (action.includes('reject') || action.includes('fail') || action.includes('cancel')) return 'danger';
  if (action.includes('update') || action.includes('decision') || action.includes('validate')) return 'warning';
  return 'neutral';
}

export function AuditPage() {
  const [items, setItems] = useState<AuditItem[]>([]);
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [entityType, setEntityType] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await auditApi.list({
        ...(action ? { action } : {}),
        ...(actor.trim() ? { actorPublicId: actor.trim() } : {}),
        ...(entityType.trim() ? { entityType: entityType.trim() } : {}),
      });
      setItems(Array.isArray(res) ? res : res.items);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Journal indisponible.');
    } finally {
      setLoading(false);
    }
  }, [action, actor, entityType]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <Spinner label="Chargement du journal d'audit..." />;

  return (
    <>
      <PageHeader title="Journal d'audit" subtitle="Consultation seule : le journal est conservé, jamais modifié ni effacé (21.5, R6)." />
      <ExportActions resource="audit" label="Exporter l’audit" />
      {error ? <Alert kind="error">{error}</Alert> : null}

      <section className="card" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <Select label="Filtrer par action" value={action} onChange={setAction} options={ACTIONS} />
        <Input label="Acteur (Public ID)" value={actor} onChange={setActor} placeholder="UUID" />
        <div className="card-note" style={{ flexBasis: '100%' }}>
          {items.length} entre(s) -- chaque ligne tracée l'acteur, l\'action, la ressource et la date.
        </div>
      </section>

      <section className="card" style={{ padding: 0 }}>
        {items.length === 0 ? (
          <div style={{ padding: 20 }}><Empty>Aucune entre pour ces filtres.</Empty></div>
        ) : (
          <DataTable
            columns={[
              { key: 'date', header: 'Date' },
              { key: 'actor', header: 'Acteur' },
              { key: 'action', header: 'Action' },
              { key: 'entity', header: 'Ressource' },
              { key: 'ref', header: 'Référence' },
            ]}
            rows={items.map((a) => [
              formatDateTime(a.createdAt),
              a.actorPublicId ?? 'système',
              <Badge status={auditTone(a.action)} label={a.action} />,
              a.entityType ?? '--',
              a.entityPublicId ?? '--',
            ])}
          />
        )}
      </section>
    </>
  );
}
