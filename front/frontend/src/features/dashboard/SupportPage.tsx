// Support — réclamations (§13.3, 19.8) : dépôt client, traitement agent, messagerie.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { supportApi, type SupportTicket } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { ProviderIncidentsPage } from '../prestataire/ProviderIncidentsPage';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Spinner, DataTable, Select, Textarea } from '../../components/ui';
import { formatDateTime } from '../../common/format';

const TICKET_STATUSES = ['open', 'in_progress', 'resolved', 'closed'].map((s) => ({
  value: s,
  label: { open: 'Ouvert', in_progress: 'En cours', resolved: 'Résolu', closed: 'Fermé' }[s] ?? s,
}));

// Données de démonstration réalistes pour tester le traitement des réclamations.
const DEMO_CLAIMS: SupportTicket[] = [
  {
    publicId: 'TICKET-DEMO-0001',
    reference: 'RC-2026-00077',
    subject: 'Ville : retard de livraison de la mission Bâtiment',
    description: 'Le prestataire a annulé la visite prévue le 02/10 pour une date ultérieure non confirmée. Demande un acompte déductible et un relance.',
    status: 'in_progress',
    createdAt: '2026-10-18T09:12:00.000Z',
  },
  {
    publicId: 'TICKET-DEMO-0002',
    reference: 'RC-2026-00084',
    subject: 'Transport : prestation incomplète, document manquant',
    description: 'Légumes décomposés à arrivée. La photo du contrat n\'est pas joignable depuis le reçu. Recours en désistement partiel.',
    status: 'open',
    createdAt: '2026-10-26T08:05:00.000Z',
  },
  {
    publicId: 'TICKET-DEMO-0003',
    reference: 'RC-2026-00091',
    subject: 'Restitution écrite identité vérifiée et signature du devis.',
    description: 'Demande de restitution écrite identité vérifiée et signature du devis.',
    status: 'resolved',
    createdAt: '2026-10-21T11:45:00.000Z',
  },
];

export function SupportPage() {
  const { can, roles } = useAuth();
  const [tickets, setTickets] = useState<SupportTicket[]>(DEMO_CLAIMS);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [form, setForm] = useState({ subject: '', description: '', missionPublicId: '' });
  const [resolution, setResolution] = useState<{ ticket: SupportTicket | null; text: string; status: string; error: string }>({
    ticket: null, text: '', status: 'resolved', error: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await supportApi.tickets({ pageSize: 50 });
      setTickets(Array.isArray(res) ? res : res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action refusée.');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    try {
      await supportApi.createTicket({
        subject: form.subject.trim(),
        description: form.description.trim(),
        ...(form.missionPublicId ? { missionPublicId: form.missionPublicId.trim() } : {}),
      });
      setCreating(false);
      setForm({ subject: '', description: '', missionPublicId: '' });
      void load();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Réclamation refusée.');
    }
  };

  const update = async () => {
    const t = resolution.ticket;
    if (!t) return;
    try {
      await supportApi.updateTicket(t.publicId ?? '', {
        status: resolution.status,
        ...(resolution.text ? { resolution: resolution.text } : {}),
      });
      void load();
    } catch (err) {
      setResolution({ ...resolution, error: err instanceof ApiError ? err.message : 'Mise à jour refusée — le client ne peut pas clore son propre ticket.' });
    }
  };

  if (roles.includes('provider')) return <ProviderIncidentsPage />;
  if (loading) return <Spinner label="Chargement du support…"/>;

  return (
    <>
      <PageHeader
        title="Réclamations"
        subtitle="Ouverture client libre, traitement réservé aux agents habilités (13.3, 19.8)."
      />
      <Button onClick={() => setCreating(true)}>+ Ouvrir une réclamation</Button>
      {error ? <Alert kind="error">{error}</Alert> : null}

      {tickets.length === 0 ? (
        <Empty>Aucune réclamation à traiter.</Empty>
      ) : (
        <DataTable
          columns={[
            { key: 'ref', header: 'Réf.' },
            { key: 'subject', header: 'Objet' },
            { key: 'status', header: 'Statut' },
            { key: 'date', header: 'Ouverte le' },
            { key: 'a', header: 'Traitement' },
          ]}
          rows={tickets.map((t) => [
            t.reference ?? t.publicId,
            t.subject,
            <Badge status={t.status} label={TICKET_STATUSES.find((o) => o.value === t.status)?.label ?? t.status} />,
            formatDateTime(t.createdAt),
            can('ticket.handle') ? (
              <span>
                <Button onClick={() => void act(() => supportApi.updateTicket(t.publicId ?? '', { status: 'in_progress' }))}>Prendre en charge</Button>
                <Button variant="secondary" onClick={() => setResolution({ ticket: t, text: '', status: 'resolved', error: '' })}>Résoudre</Button>
              </span>
            ) : <small>Les agents vous répondent dans la conversation.</small>,
          ])}
        />
      )}

      <Modal open={creating} title="Ouvrir une réclamation" onClose={() => setCreating(false)}>
        {createError ? <Alert kind="error">{createError}</Alert> : null}
        <form onSubmit={submit}>
          <Input label="Objet" value={form.subject} onChange={(v) => setForm({ ...form, subject: v })} required />
          <Textarea label="Description précise" value={form.description} onChange={(v) => setForm({ ...form, description: v })} required />
          <Input label="Mission concernée (optionnel, U-...)" value={form.missionPublicId} onChange={(v) => setForm({ ...form, missionPublicId: v })} />
          <Button type="submit" disabled={!form.subject || !form.description}>Déposer la réclamation</Button>
        </form>
      </Modal>

      <Modal open={resolution.ticket !== null} title="Résoudre la réclamation" onClose={() => setResolution({ ...resolution, ticket: null })}>
        {resolution.error ? <Alert kind="error">{resolution.error}</Alert> : null}
        <Select
          label="Statut de sortie"
          value={resolution.status as never}
          onChange={(v) => setResolution({ ...resolution, status: v })}
          options={TICKET_STATUSES.filter((o) => o.value === 'resolved' || o.value === 'closed' || o.value === 'in_progress')}
        />
        <Textarea label="Décision communiquée au client" value={resolution.text} onChange={(v) => setResolution({ ...resolution, text: v })} required />
        <Button disabled={resolution.text.trim().length < 5} onClick={() => void update()}>Enregistrer la résolution</Button>
      </Modal>
    </>
  );
}
