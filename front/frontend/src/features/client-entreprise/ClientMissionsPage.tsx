// Mes missions — ordres reçus, conditions financières et confirmations.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ClipboardList, Download, Search, X } from 'lucide-react';
import { missionsApi, type MissionDetail } from '../../api/endpoints';
import {
  CAlert,
  CMobileCard,
  CEmpty,
  CPageHead,
  CSpinner,
  StatusBadge,
  errorMessage,
  formatDate,
  formatFcfa,
  labelFor,
} from './client-ui';

const MISSION_STATUSES = [
  'draft_order', 'order_sent', 'accepted', 'refused', 'deposit_pending', 'in_progress',
  'on_hold', 'evidence_submitted', 'awaiting_client_confirmation', 'completed', 'closed', 'cancelled',
];

export function ClientMissionsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const [items, setItems] = useState<MissionDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState('');
  const [filters, setFilters] = useState({ q: '', status: params.get('statut') ?? '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await missionsApi.list({ page: 1, pageSize: 100 });
      setItems(Array.isArray(res) ? res : res.items ?? []);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Vos missions sont momentanément indisponibles.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return items.filter((m) => {
      if (filters.status && m.status !== filters.status) return false;
      if (q) {
        const provider = `${m.providerFirstName ?? ''} ${m.providerLastName ?? ''}`;
        if (!`${m.publicId} ${m.title ?? ''} ${m.requestReference ?? ''} ${provider}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [items, filters]);

  const download = async (publicId: string) => {
    setDownloading(publicId);
    setError('');
    try {
      await missionsApi.downloadOrderPdf(publicId);
    } catch (err) {
      setError(errorMessage(err, "Le PDF de l'ordre de mission est indisponible."));
    } finally {
      setDownloading('');
    }
  };

  return (
    <>
      <CPageHead
        eyebrow="Interventions"
        title="Mes missions"
        subtitle="Consultez les ordres de mission transmis par votre agent, les conditions financières et les étapes qui vous sont réservées."
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}

      <section className="cp-toolbar" aria-label="Filtres des missions">
        <label className="cp-field cp-field--wide">
          <span>Rechercher</span>
          <span className="cp-search">
            <Search size={15} />
            <input className="cp-input" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="Référence, prestataire, prestation…" />
          </span>
        </label>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">Tous les statuts</option>
            {MISSION_STATUSES.map((s) => <option key={s} value={s}>{labelFor('mission', s)}</option>)}
          </select>
        </label>
        <div className="cp-toolbar__actions">
          <button type="button" className="cp-btn cp-btn--secondary cp-toolbar__reset" onClick={() => setFilters({ q: '', status: '' })}><X size={15} /> Réinitialiser</button>
        </div>
      </section>

      <div className="cp-between" style={{ marginBottom: 10 }}>
        <span className="cp-hint">{visible.length} mission{visible.length > 1 ? 's' : ''}</span>
        <span className="cp-hint">L'ordre de mission PDF est signé ALL BUSINESS et le prestataire.</span>
      </div>

      {loading ? <CSpinner label="Chargement des missions…" /> : null}
      {!loading && visible.length === 0 ? <CEmpty icon={ClipboardList}>Aucune mission ne correspond à ces critères.</CEmpty> : null}

      {!loading && visible.length > 0 ? (
        <>
          <div className="cp-table-wrap">
            <table className="cp-table">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Prestation</th>
                  <th>Prestataire</th>
                  <th>Intervention</th>
                  <th>Montant</th>
                  <th>Acompte</th>
                  <th>Statut</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((m) => {
                  const provider = `${m.providerFirstName ?? ''} ${m.providerLastName ?? ''}`.trim() || m.providerPublicId;
                  return (
                    <tr key={m.publicId}>
                      <td className="is-ref">{m.publicId}</td>
                      <td>
                        <div className="is-strong">{m.title || 'Prestation'}</div>
                        <div className="cp-hint" style={{ marginTop: 2 }}>{m.requestReference ? `Demande ${m.requestReference}` : m.location}</div>
                      </td>
                      <td>{provider}</td>
                      <td className="is-muted">{m.startDate ? formatDate(m.startDate) : 'À planifier'}{m.endDate ? ` → ${formatDate(m.endDate)}` : ''}</td>
                      <td className="cp-money">{formatFcfa(m.amount)}</td>
                      <td className="cp-money">{formatFcfa(m.depositAmount)}</td>
                      <td><StatusBadge status={m.status} label={labelFor('mission', m.status)} /></td>
                      <td>
                        <div className="cp-row">
                          <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate(`/espace-entreprise/missions/${m.publicId}`)}>Ouvrir</button>
                          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={downloading === m.publicId} onClick={() => void download(m.publicId)} title="Télécharger l'ordre de mission">
                            <Download size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="cp-cards-mobile">
            {visible.map((m) => (
              <CMobileCard
                key={m.publicId}
                reference={m.publicId}
                title={m.title || 'Prestation'}
                badge={<StatusBadge status={m.status} label={labelFor('mission', m.status)} />}
                meta={<><span>{m.startDate ? formatDate(m.startDate) : 'À planifier'}</span><span>{formatFcfa(m.amount)}</span></>}
                action={<>
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate(`/espace-entreprise/missions/${m.publicId}`)}>Ouvrir</button>
                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={downloading === m.publicId} onClick={() => void download(m.publicId)}><Download size={14} /> PDF</button>
                </>}
              />
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
