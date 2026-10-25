// Demandes : liste filtrée par rôle (le backend affiche le filtre) et création client.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { requestsApi, type RequestItem } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Empty, PageHeader, Spinner, DataTable, Modal, Input, Textarea } from '../../components/ui';
import { statusLabel, formatDate } from '../../common/format';

export function RequestsPage() {
  const { permissions } = useAuth();
  const mayCreate = permissions.includes('request.create');
  const [items, setItems] = useState<RequestItem[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await requestsApi.list();
      const list = Array.isArray(res) ? res : res.items;
      setItems(list);
      setTotal(Array.isArray(res) ? list.length : res.total);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const navigate = useNavigate();
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    try {
      const created = await requestsApi.create({ title, description, location });
      setCreating(false);
      navigate(`/demandes/${created.publicId}`);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'La création a échoué.');
    }
  };

  if (loading) return <Spinner label="Chargement des demandes…" />;
  return (
    <>
      <PageHeader title="Demandes de services" subtitle={`${total} demande(s) visible(s) selon vos habilitations.`} />
      {mayCreate ? <Button onClick={() => setCreating(true)}>+ Nouvelle demande</Button> : null}
      <div style={{ height: 12 }} />
      {error ? <Alert kind="error">{error}</Alert> : null}
      {items.length === 0 ? (
        <Empty>Aucune demande — {mayCreate ? 'créez la première avec le bouton ci-dessus.' : 'rien vous est accessible pour le moment.'}</Empty>
      ) : (
        <DataTable
          columns={[
            { key: 'ref', header: 'Référence' },
            { key: 'title', header: 'Objet' },
            { key: 'location', header: 'Lieu' },
            { key: 'status', header: 'Statut' },
            { key: 'date', header: 'Créée le' },
            { key: 'a', header: 'Détail' },
          ]}
          rows={items.map((r) => [
            <span className="mono">{r.reference}</span>,
            r.title,
            r.location,
            <Badge status={r.status} label={statusLabel('request', r.status)} />,
            formatDate(r.createdAt),
            <Link to={`/demandes/${r.publicId}`}><button type="button" className="btn btn--secondary">Ouvrir</button></Link>,
          ])}
        />
      )}
      <Modal open={creating} title="Nouvelle demande de service" onClose={() => setCreating(false)}>
        {createError ? <Alert kind="error">{createError}</Alert> : null}
        <form onSubmit={create}>
          <Input label="Objet de la demande" value={title} onChange={setTitle} required />
          <Textarea label="Description précise du besoin" value={description} onChange={setDescription} required />
          <Input label="Lieu d'intervention (quartier, ville)" value={location} onChange={setLocation} required />
          <Button type="submit" disabled={!title || !description}>Soumettre la demande</Button>
        </form>
      </Modal>
    </>
  );
}
