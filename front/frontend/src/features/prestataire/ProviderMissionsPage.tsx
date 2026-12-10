// Mes missions — centre de gestion du prestataire.
// Trois badges numérotés et cliquables (reçues, acceptées, rejetées), filtres,
// tableau professionnel et actions distinctes (Consulter / Télécharger le PDF).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2, ClipboardList, Download, Eye, Inbox, Search, XCircle,
} from 'lucide-react';
import { ApiError, apiBlobUrl } from '../../api/client';
import { missionsApi, type MissionDetail } from '../../api/endpoints';
import { Alert, Badge, Modal, PageHeader, Spinner } from '../../components/ui';
import { formatDate, formatFcfa, statusLabel } from '../../common/format';
import './prestataire.css';

type Bucket = 'received' | 'accepted' | 'rejected';

const ACCEPTED = ['accepted', 'deposit_pending', 'in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation', 'completed', 'closed'];

function clientName(m: MissionDetail): string {
  const name = [m.clientFirstName, m.clientLastName].filter(Boolean).join(' ').trim();
  return m.clientBusinessName || name || 'Client ALL BUSINESS';
}

function bucketOf(m: MissionDetail): Bucket | null {
  if (m.status === 'order_sent') return 'received';
  if (m.status === 'refused' || m.status === 'cancelled') return 'rejected';
  if (ACCEPTED.includes(m.status)) return 'accepted';
  return null;
}

export function ProviderMissionsPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const initialBucket = (() => {
    const fromQuery = searchParams.get('bucket');
    if (fromQuery === 'received' || fromQuery === 'accepted' || fromQuery === 'rejected') return fromQuery as Bucket;
    const fromState = (location.state as { bucket?: string } | null)?.bucket;
    if (fromState === 'received' || fromState === 'accepted' || fromState === 'rejected') return fromState as Bucket;
    return 'received' as Bucket;
  })();
  const [items, setItems] = useState<MissionDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [bucket, setBucket] = useState<Bucket>(initialBucket);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [downloading, setDownloading] = useState<string | null>(null);
  const perPage = 10;

  const viewPdf = async (publicId: string) => {
    try {
      const url = await apiBlobUrl(`/missions/${publicId}/order.pdf`, 'application/pdf');
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(url);
      setPreviewId(publicId);
      setPreviewOpen(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Consultation du PDF impossible.');
    }
  };

  useEffect(() => {
    const b = searchParams.get('bucket');
    if (b === 'received' || b === 'accepted' || b === 'rejected') setBucket(b);
  }, [searchParams]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await missionsApi.list();
      setItems(Array.isArray(res) ? res : res.items);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Vos missions sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!info) return; const t = window.setTimeout(() => setInfo(''), 2000); return () => window.clearTimeout(t); }, [info]);
  useEffect(() => { setPage(1); }, [bucket, showAll, query, from, to]);

  const counts = useMemo(() => ({
    received: items.filter((m) => bucketOf(m) === 'received').length,
    accepted: items.filter((m) => bucketOf(m) === 'accepted').length,
    rejected: items.filter((m) => bucketOf(m) === 'rejected').length,
  }), [items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const start = from ? new Date(`${from}T00:00:00`).getTime() : null;
    const end = to ? new Date(`${to}T23:59:59`).getTime() : null;
    return items
      .filter((m) => (showAll ? true : bucketOf(m) === bucket))
      .filter((m) => {
        const created = new Date(m.createdAt).getTime();
        if (start !== null && created < start) return false;
        if (end !== null && created > end) return false;
        if (!needle) return true;
        const haystack = [m.publicId, m.title, m.requestReference, m.location, clientName(m), statusLabel('mission', m.status)]
          .filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(needle);
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [items, bucket, showAll, query, from, to]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / perPage));
  const current = Math.min(page, pageCount);
  const visible = filtered.slice((current - 1) * perPage, current * perPage);

  const download = async (m: MissionDetail) => {
    setDownloading(m.publicId);
    setInfo('');
    setError('');
    try {
      await missionsApi.downloadOrderPdf(m.publicId);
      setInfo(`Ordre de mission ${m.publicId} téléchargé.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléchargement du PDF impossible.');
    } finally {
      setDownloading(null);
    }
  };

  const selectBucket = (next: Bucket) => {
    setBucket(next);
    setShowAll(false);
  };

  const badges: { key: Bucket; label: string; count: number; icon: typeof Inbox }[] = [
    { key: 'received', label: 'Missions reçues', count: counts.received, icon: Inbox },
    { key: 'accepted', label: 'Missions acceptées', count: counts.accepted, icon: CheckCircle2 },
    { key: 'rejected', label: 'Missions rejetées', count: counts.rejected, icon: XCircle },
  ];

  return (
    <div className="pv-page">
      <PageHeader
        title="Mes missions"
        subtitle="Les missions vous sont attribuées exclusivement par le responsable des opérations. Consultez l’ordre, acceptez-le et signez-le, ou rejetez-le avec un motif."
      />

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      <div className="pv-stats">
        {badges.map((b, index) => {
          const Icon = b.icon;
          const active = !showAll && bucket === b.key;
          return (
            <button
              key={b.key}
              type="button"
              className={`pv-stat${active ? ' pv-stat--active' : ''}`}
              style={active ? { borderColor: 'var(--cl-primary)', boxShadow: '0 0 0 3px var(--cl-primary-soft)' } : undefined}
              onClick={() => selectBucket(b.key)}
              aria-pressed={active}
            >
              <span className="pv-stat__top">
                <span className="pv-stat__icon"><Icon size={17} /></span>
                <span className="pv-tab__count">{b.count}</span>
              </span>
              <span className="pv-stat__value">{b.count}</span>
              <span className="pv-stat__label">{b.label}</span>
            </button>
          );
        })}
      </div>

      <div className="pv-filters" role="search">
        <label className="pv-search">
          <Search size={15} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Référence, prestation, client, lieu…"
            aria-label="Rechercher une mission"
          />
        </label>
        <button type="button" className="btn btn--primary btn--sm" onClick={() => undefined}>
          Rechercher
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => { setQuery(''); setFrom(''); setTo(''); }}
        >
          Réinitialiser
        </button>
        <span className="pv-filters__spacer" />
        <button
          type="button"
          className={`btn btn--${showAll ? 'primary' : 'secondary'} btn--sm`}
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll ? 'Toutes les missions' : 'Afficher tout'}
        </button>
        <span className="pv-muted" style={{ alignSelf: 'center' }}>{filtered.length} résultat{filtered.length > 1 ? 's' : ''}</span>
      </div>

      {loading ? <Spinner label="Chargement de vos missions…" /> : null}

      {!loading && filtered.length === 0 ? (
        <div className="pv-empty">
          <ClipboardList size={24} style={{ marginBottom: 6 }} />
          <br />
          {showAll ? 'Aucune mission ne correspond à ces filtres.' : `Aucune mission dans « ${badges.find((b) => b.key === bucket)?.label} ».`}
        </div>
      ) : null}

      {!loading && visible.length > 0 ? (
        <>
          <div className="pv-table-wrap">
            <table className="pv-table">
              <thead>
                <tr>
                  <th scope="col">Référence</th>
                  <th scope="col">Prestation</th>
                  <th scope="col">Client</th>
                  <th scope="col">Date de réception</th>
                  <th scope="col">Statut</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((m) => (
                  <tr key={m.publicId}>
                    <td data-label="Référence" className="pv-td-main"><span className="pv-ref">{m.publicId}</span></td>
                    <td data-label="Prestation">
                      <span className="pv-cell-title">{m.title || 'Prestation'}</span>
                      <span className="pv-cell-sub">{formatFcfa(m.amount)} · net {formatFcfa(m.commission?.estimatedProviderNet ?? m.amount - Math.round((m.amount * m.commissionRatePct) / 100))}</span>
                    </td>
                    <td data-label="Client">{clientName(m)}</td>
                    <td data-label="Date de réception">{formatDate(m.createdAt)}</td>
                    <td data-label="Statut"><Badge status={m.status} label={statusLabel('mission', m.status)} /></td>
                    <td data-label="Actions" className="pv-td-actions">
                      <div className="pv-actions">
                        <button type="button" className="pv-action" onClick={() => void viewPdf(m.publicId)}>
                          <Eye size={13} /> Consulter
                        </button>
                        <Link className="pv-action pv-action--examiner" to={`/missions/${m.publicId}`}>
                          <CheckCircle2 size={13} /> Examiner
                        </Link>
                        <button
                          type="button"
                          className="pv-action"
                          disabled={downloading === m.publicId}
                          onClick={() => void download(m)}
                        >
                          <Download size={13} /> {downloading === m.publicId ? 'En cours…' : 'Télécharger'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pv-pagination">
            <span className="pv-muted">
              {filtered.length} mission{filtered.length > 1 ? 's' : ''} · page {current} sur {pageCount}
            </span>
            <div className="pv-pagination__pages">
              <button type="button" className="pv-page-btn" disabled={current === 1} onClick={() => setPage(current - 1)}>‹</button>
              {Array.from({ length: pageCount }, (_, i) => i + 1)
                .filter((n) => Math.abs(n - current) <= 2 || n === 1 || n === pageCount)
                .map((n, idx, list) => (
                  <span key={n} style={{ display: 'inline-flex', gap: 4 }}>
                    {idx > 0 && list[idx - 1] !== n - 1 ? <span className="pv-muted" style={{ alignSelf: 'center' }}>…</span> : null}
                    <button type="button" className={`pv-page-btn${n === current ? ' is-active' : ''}`} onClick={() => setPage(n)}>{n}</button>
                  </span>
                ))}
              <button type="button" className="pv-page-btn" disabled={current === pageCount} onClick={() => setPage(current + 1)}>›</button>
            </div>
          </div>
        </>
      ) : null}

      <Modal open={previewOpen} title={`Aperçu — ${previewId ?? ''}`} onClose={() => { if (previewUrl) URL.revokeObjectURL(previewUrl); setPreviewUrl(null); setPreviewOpen(false); setPreviewId(null); }}>
        {previewUrl ? (
          <iframe src={previewUrl} title={`Aperçu ${previewId}`} style={{ width: '100%', height: '72vh', border: 0, borderRadius: 8 }} />
        ) : (
          <Spinner label="Chargement de l'aperçu…" />
        )}
      </Modal>
    </div>
  );
}
