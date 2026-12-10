// Registre des ordres de mission — accessible aux acteurs qui suivent les dossiers.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { missionsApi, type MissionOrderRow } from '../../api/endpoints';
import { Alert, Badge, Empty, PageHeader, Spinner } from '../../components/ui';
import { formatDateTime, formatFcfa, statusLabel } from '../../common/format';

export function MissionOrdersPage() {
  const [rows, setRows] = useState<MissionOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await missionsApi.orders();
      setRows(Array.isArray(res) ? res : []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registre indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!term) return true;
      return (
        (o.publicId ?? '').toLowerCase().includes(term) ||
        (o.title ?? '').toLowerCase().includes(term) ||
        (o.agentSignerName ?? '').toLowerCase().includes(term) ||
        (o.providerSignerName ?? '').toLowerCase().includes(term)
      );
    });
  }, [rows, q, statusFilter]);

  const stats = useMemo(() => ({
    total: rows.length,
    sent: rows.filter((o) => o.sentAt).length,
    signedAgent: rows.filter((o) => o.agentSignedAt).length,
    signedProvider: rows.filter((o) => o.providerSignedAt).length,
  }), [rows]);

  if (loading) return <Spinner label="Chargement des ordres de mission…" />;

  return (
    <>
      <PageHeader
        title="Ordres de mission"
        subtitle="Registre des ordres émis, de leur signature et de leur suivi. Chaque version reste consultable dans la fiche de la mission."
      />
      {error ? <Alert kind="error">{error}</Alert> : null}

      <div className="stat-grid" style={{ marginBottom: 16 }}>
        <div className="stat"><span className="stat__value">{stats.total}</span><span className="stat__label">Ordres</span></div>
        <div className="stat"><span className="stat__value">{stats.sent}</span><span className="stat__label">Envoyés</span></div>
        <div className="stat"><span className="stat__value">{stats.signedAgent}</span><span className="stat__label">Signés (agent)</span></div>
        <div className="stat"><span className="stat__value">{stats.signedProvider}</span><span className="stat__label">Signés (prestataire)</span></div>
      </div>

      <div className="grid-form" style={{ marginBottom: 12 }}>
        <div className="field">
          <label>Rechercher</label>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Référence, objet, signataire…"
          />
        </div>
        <div className="field">
          <label>Statut</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">Tous</option>
            <option value="draft_order">Brouillon</option>
            <option value="order_sent">Envoyé</option>
            <option value="accepted">Accepté</option>
            <option value="refused">Refusé</option>
            <option value="in_progress">En cours</option>
            <option value="completed">Terminé</option>
            <option value="cancelled">Annulé</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <Empty>Aucun ordre de mission pour le moment.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mission</th>
                <th>Objet</th>
                <th>Version</th>
                <th>Montant</th>
                <th>Statut</th>
                <th>Envoyé le</th>
                <th>Signatures</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((order) => (
                <tr key={`${order.publicId}-${order.orderId}`}>
                  <td data-label="Mission" className="mono">{order.publicId}</td>
                  <td data-label="Objet">{order.title}</td>
                  <td data-label="Version">v{order.version}</td>
                  <td data-label="Montant" className="money">{formatFcfa(order.amount)}</td>
                  <td data-label="Statut"><Badge status={order.status} label={statusLabel('mission', order.status)} /></td>
                  <td data-label="Envoyé le">{order.sentAt ? formatDateTime(order.sentAt) : '—'}</td>
                  <td data-label="Signatures">
                    <div className="order-signatures">
                      <span className={order.agentSignedAt ? 'is-signed' : ''}>
                        {order.agentSignedAt ? '✓ Agent' : (order.agentSignerName ?? 'Agent en attente')}
                      </span>
                      <span className={order.providerSignedAt ? 'is-signed' : ''}>
                        {order.providerSignedAt ? '✓ Prestataire' : (order.providerSignerName ?? 'Prestataire en attente')}
                      </span>
                    </div>
                  </td>
                  <td data-label="Action">
                    <Link to={`/missions/${order.publicId}`} className="btn btn--secondary btn--sm">Ouvrir</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
