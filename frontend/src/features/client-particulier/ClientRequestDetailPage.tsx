// Détail d'une demande — évolution précise, pièces jointes et missions liées.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, FileText, Paperclip, UserRound } from 'lucide-react';
import { requestsApi, type RequestDetail } from '../../api/endpoints';
import {
  CAlert,
  CEmpty,
  CPageHead,
  CPanel,
  CSpinner,
  StatusBadge,
  errorMessage,
  formatDate,
  formatDateTime,
  formatFcfa,
  labelFor,
} from './client-ui';

const STEPS = [
  { key: 'submitted', label: 'Demande reçue' },
  { key: 'in_review', label: 'Prise en charge' },
  { key: 'assigned', label: 'Agent affecté' },
  { key: 'mission_created', label: 'Mission créée' },
  { key: 'closed', label: 'Dossier clôturé' },
];

function stepIndex(status: string): number {
  const index = STEPS.findIndex((s) => s.key === status);
  return index >= 0 ? index : status === 'cancelled' ? 0 : 1;
}

export function ClientRequestDetailPage() {
  const { publicId = '' } = useParams();
  const navigate = useNavigate();
  const [request, setRequest] = useState<RequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [downloading, setDownloading] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRequest(await requestsApi.get(publicId));
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Cette demande est introuvable.'));
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => { void load(); }, [load]);

  const download = async (filePublicId: string, name: string) => {
    setDownloading(filePublicId);
    setInfo('');
    try {
      await requestsApi.downloadAttachment(publicId, filePublicId, name);
    } catch (err) {
      setInfo(errorMessage(err, 'Téléchargement impossible.'));
    } finally {
      setDownloading('');
    }
  };

  if (loading) return <CSpinner label="Chargement du dossier…" />;
  if (error || !request) {
    return (
      <>
        <CPageHead title="Demande" actions={<button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-client/demandes')}><ArrowLeft size={15} /> Retour</button>} />
        <CAlert kind="error">{error || 'Demande introuvable.'}</CAlert>
      </>
    );
  }

  const index = stepIndex(request.status);

  return (
    <>
      <CPageHead
        eyebrow={`Dossier ${request.reference || request.publicId}`}
        title={request.title}
        subtitle={`Soumise le ${formatDateTime(request.createdAt)} · ${request.categoryName || 'Secteur non précisé'}`}
        actions={<button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-client/demandes')}><ArrowLeft size={15} /> Mes demandes</button>}
      />

      {info ? <CAlert kind={info.includes('impossible') ? 'error' : 'info'}>{info}</CAlert> : null}

      <CPanel title="Évolution du dossier" subtitle="Chaque changement de statut est horodaté." className="cp-card" bodyClassName="cp-card__body" >
        <div className="cp-between" style={{ marginBottom: 14 }}>
          <StatusBadge status={request.status} label={labelFor('request', request.status)} />
          <span className="cp-hint">Agent responsable : <strong style={{ color: 'var(--cp-ink)' }}>{(request as { agentName?: string }).agentName || 'en attente d’affectation'}</strong></span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${STEPS.length}, 1fr)`, gap: 6 }}>
          {STEPS.map((s, i) => (
            <div key={s.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ height: 7, borderRadius: 99, background: i <= index ? 'var(--cp-primary)' : 'var(--cp-surface-3)' }} />
              <span className="cp-hint" style={{ fontSize: 10.6, fontWeight: i <= index ? 700 : 500, color: i <= index ? 'var(--cp-ink)' : 'var(--cp-muted)' }}>{s.label}</span>
            </div>
          ))}
        </div>
      </CPanel>

      <div className="cp-detail-grid" style={{ marginTop: 16 }}>
        <div className="cp-stack">
          <CPanel title="Informations de la demande">
            <div className="cp-kv"><span>Référence</span><strong>{request.reference || request.publicId}</strong></div>
            <div className="cp-kv"><span>Secteur / service</span><strong>{request.categoryName || '—'}</strong></div>
            <div className="cp-kv"><span>Lieu d'intervention</span><strong>{request.location}</strong></div>
            <div className="cp-kv"><span>Date de soumission</span><strong>{formatDateTime(request.createdAt)}</strong></div>
            <div className="cp-kv"><span>Début souhaité</span><strong>{request.desiredStartDate ? formatDate(request.desiredStartDate) : 'Non précisé'}</strong></div>
            <div className="cp-kv"><span>Fin souhaitée</span><strong>{request.desiredEndDate ? formatDate(request.desiredEndDate) : 'Non précisée'}</strong></div>
            <div className="cp-kv"><span>Budget indicatif</span><strong>{request.budgetFcfa ? formatFcfa(request.budgetFcfa) : 'À définir'}</strong></div>
            <p style={{ fontSize: 13.3, color: 'var(--cp-ink-soft)', marginTop: 14, whiteSpace: 'pre-wrap' }}>{request.description}</p>
            {request.constraintsText ? (
              <div style={{ marginTop: 14, padding: 12, borderRadius: 11, background: 'var(--cp-surface-2)', border: '1px solid var(--cp-line)' }}>
                <strong style={{ fontSize: 12 }}>Informations complémentaires</strong>
                <p className="cp-hint" style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{request.constraintsText}</p>
              </div>
            ) : null}
          </CPanel>

          <CPanel title="Pièces jointes" subtitle="Documents et photos transmis avec la demande.">
            {!request.attachments || request.attachments.length === 0 ? (
              <CEmpty icon={Paperclip}>Aucune pièce jointe sur ce dossier.</CEmpty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {request.attachments.map((a) => (
                  <div key={a.publicId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--cp-line)' }}>
                    <Paperclip size={15} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: 12.8 }}>{a.originalName}<small className="cp-hint" style={{ display: 'block' }}>{Math.round(a.sizeBytes / 1024)} Ko</small></span>
                    <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={downloading === a.publicId} onClick={() => void download(a.publicId, a.originalName)}>
                      <Download size={14} /> {downloading === a.publicId ? '…' : 'Télécharger'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </CPanel>
        </div>

        <div className="cp-stack">
          <CPanel title="Historique" subtitle="Traçabilité du traitement.">
            <ul className="cp-timeline">
              {(request.history && request.history.length > 0
                ? request.history
                : [{ id: 0, fromStatus: null, toStatus: request.status, reason: null, createdAt: request.createdAt }]
              ).map((h) => (
                <li key={h.id}>
                  <strong>{labelFor('request', h.toStatus)}</strong>
                  <small>{formatDateTime(h.createdAt)}</small>
                  {h.reason ? <p>{h.reason}</p> : null}
                </li>
              ))}
            </ul>
          </CPanel>

          <CPanel title="Missions liées" subtitle="Ordres de mission générés pour ce dossier.">
            {!request.missions || request.missions.length === 0 ? (
              <CEmpty icon={FileText}>Aucune mission pour le moment.</CEmpty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {request.missions.map((m) => (
                  <button
                    key={m.publicId}
                    type="button"
                    className="cp-quick__item"
                    onClick={() => navigate(`/espace-client/missions/${m.publicId}`)}
                  >
                    <span className="cp-quick__icon"><FileText size={15} /></span>
                    <span style={{ flex: 1 }}>
                      <strong>{m.publicId}</strong>
                      <small>{formatFcfa(m.amount)} · {labelFor('mission', m.status)}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </CPanel>

          <CPanel title="Assistance" subtitle="Un agent suit votre dossier.">
            <div className="cp-row" style={{ gap: 10 }}>
              <UserRound size={18} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 650 }}>Agent du centre d'appels</div>
                <div className="cp-hint">Échangez par la messagerie pour toute précision.</div>
              </div>
            </div>
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" style={{ marginTop: 12 }} onClick={() => navigate('/espace-client/messages')}>
              Ouvrir la messagerie
            </button>
          </CPanel>
        </div>
      </div>
    </>
  );
}
