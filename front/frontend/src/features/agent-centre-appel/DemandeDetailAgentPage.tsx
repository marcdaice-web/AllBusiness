// Consultation d'une demande — fiche détaillée et lecture seule.
// Aucune action de validation n'est proposée ici : l'analyse et les décisions
// (accepter, modifier, refaire, rejeter, annuler) restent dans l'assistance IA.
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Info,
  Paperclip,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  assistantApi,
  missionsApi,
  requestsApi,
  type AssistantAnalysis,
  type MissionDetail,
  type RequestAttachment,
  type RequestDetail,
} from '../../api/endpoints';
import { formatDate, formatDateTime, formatFcfa, statusLabel } from '../../common/format';
import { AgentSpinner, StatusPill } from './agent-ui';
import { markRequestSeen } from './dossier-seen';

const LEVEL_LABEL = {
  info: 'Information vérifiée',
  warning: 'Élément manquant',
  error: 'Incohérence détectée',
} as const;

function clientName(r: RequestDetail): string {
  const person = `${r.clientFirstName ?? ''} ${r.clientLastName ?? ''}`.trim();
  return person || 'Client';
}

function isImage(attachment: RequestAttachment): boolean {
  return /^image\//i.test(attachment.mimeType);
}

function AttachmentCard({ requestId, attachment }: { requestId: string; attachment: RequestAttachment }) {
  const [preview, setPreview] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isImage(attachment)) return;
    let cancelled = false;
    void requestsApi
      .attachmentUrl(requestId, attachment.publicId)
      .then((url) => { if (!cancelled) setPreview(url); })
      .catch(() => { if (!cancelled) setError('Aperçu indisponible'); });
    return () => { cancelled = true; };
  }, [requestId, attachment.publicId]);

  return (
    <div className="agent-attachment">
      <button
        type="button"
        className="agent-attachment__preview"
        onClick={() => { if (isImage(attachment) && preview) setOpen(true); }}
        disabled={!isImage(attachment) || !preview}
        aria-label={`Consulter ${attachment.originalName}`}
      >
        {isImage(attachment) && preview ? (
          <img src={preview} alt={attachment.originalName} />
        ) : isImage(attachment) ? (
          <span className="agent-attachment__placeholder"><ImageIcon size={22} />{error || 'Chargement…'}</span>
        ) : (
          <span className="agent-attachment__placeholder"><FileText size={22} />PDF</span>
        )}
      </button>
      <div className="agent-attachment__meta">
        <strong>{attachment.originalName}</strong>
        <small>{Math.max(1, Math.round(attachment.sizeBytes / 1024))} Ko</small>
        <div className="agent-attachment__actions">
          {isImage(attachment) && preview ? (
            <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setOpen(true)}>
              <Eye size={13} /> Consulter
            </button>
          ) : null}
          <button
            type="button"
            className="cp-btn cp-btn--secondary cp-btn--sm"
            onClick={() => void requestsApi.downloadAttachment(requestId, attachment.publicId, attachment.originalName)}
          >
            <Download size={13} /> Télécharger
          </button>
        </div>
      </div>

      {open ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setOpen(false)}>
          <div className="cp-modal cp-modal--lg agent-image-modal" role="dialog" aria-modal="true" aria-label={attachment.originalName} onClick={(e) => e.stopPropagation()}>
            <div className="cp-modal__head">
              <h2>{attachment.originalName}</h2>
              <button type="button" className="cp-modal__close" onClick={() => setOpen(false)} aria-label="Fermer">
                <X size={16} />
              </button>
            </div>
            <div className="cp-modal__body">
              <img src={preview} alt={attachment.originalName} className="agent-image-modal__img" />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function DemandeDetailAgentPage() {
  const { publicId = '' } = useParams<{ publicId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [request, setRequest] = useState<RequestDetail | null>(null);
  const [analysis, setAnalysis] = useState<AssistantAnalysis | null>(null);
  const [analysisError, setAnalysisError] = useState('');
  const [analysisLoading, setAnalysisLoading] = useState(true);
  const [analysisStarted, setAnalysisStarted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [missionPreview, setMissionPreview] = useState<MissionDetail | null>(null);
  const [missionLoading, setMissionLoading] = useState(false);
  const [missionError, setMissionError] = useState('');

  const fromList = Boolean((location.state as { fromDemandes?: boolean } | null)?.fromDemandes);

  // Dès l'ouverture, le dossier n'est plus « à consulter » : son badge disparaît.
  useEffect(() => { markRequestSeen(publicId); }, [publicId]);

  useEffect(() => {
    let cancelled = false;
    void requestsApi
      .get(publicId)
      .then((data) => { if (!cancelled) setRequest(data); })
      .catch((err) => { if (!cancelled) setError(err instanceof ApiError ? err.message : 'Demande introuvable.'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [publicId]);

  const runAnalysis = async () => {
    setAnalysisStarted(true);
    setAnalysisLoading(true);
    setAnalysisError('');
    try {
      setAnalysis(await assistantApi.analyze(publicId));
    } catch (err) {
      setAnalysisError(err instanceof ApiError ? err.message : 'Analyse IA indisponible.');
    } finally {
      setAnalysisLoading(false);
    }
  };

  // L'analyse déjà effectuée est présentée à l'ouverture ; elle peut être relancée
  // tant que le dossier n'est pas encore traité ou clôturé.
  useEffect(() => {
    if (request && ['closed', 'cancelled', 'rejected', 'approved', 'assigned', 'mission_created'].includes(request.status)) {
      setAnalysis(null);
      setAnalysisLoading(false);
      setAnalysisStarted(true);
      return;
    }
    void runAnalysis();
  }, [request?.status, runAnalysis]);

  const grouped = useMemo(() => {
    const findings = analysis?.findings ?? [];
    return {
      verified: findings.filter((f) => f.level === 'info'),
      missing: findings.filter((f) => f.level === 'warning'),
      inconsistencies: findings.filter((f) => f.level === 'error'),
      corrections: findings.filter((f) => f.suggestion),
    };
  }, [analysis]);

  const openMission = async (missionPublicId: string) => {
    setMissionError('');
    setMissionLoading(true);
    setMissionPreview(null);
    try {
      setMissionPreview(await missionsApi.get(missionPublicId));
    } catch (err) {
      setMissionError(err instanceof ApiError ? err.message : 'Mission indisponible.');
    } finally {
      setMissionLoading(false);
    }
  };

  const back = () => {
    if (fromList) navigate(-1);
    else navigate('/espace-agent/demandes');
  };

  if (loading) return <AgentSpinner label="Chargement de la demande…" />;
  if (error || !request) return <div className="cp-alert cp-alert--error">{error || 'Demande introuvable.'}</div>;

  const missions = request.missions ?? [];
  const attachments = request.attachments ?? [];
  const history = request.history ?? [];

  // Message professionnel selon l'état réel du dossier.
  const analysisBlockedMessage =
    request.status === 'mission_created'
      ? "L'analyse de l'IA n'est pas disponible pour un dossier déjà créé."
      : ['assigned', 'approved', 'in_progress'].includes(request.status)
        ? "L'analyse de l'IA n'est pas disponible pour un dossier déjà affecté."
        : ['closed', 'cancelled', 'rejected', 'completed'].includes(request.status)
          ? "L'analyse de l'IA n'est pas disponible pour un dossier déjà clôturé."
          : '';

  return (
    <>
      <button type="button" className="agent-back-link" onClick={back}>
        <ArrowLeft size={16} /> Retour aux demandes
      </button>

      <header className="agent-detail-head">
        <div>
          <div className="agent-detail-head__eyebrow">Consultation de la demande</div>
          <h1>{request.title}</h1>
          <p>{request.reference} · reçue le {formatDate(request.createdAt)}</p>
        </div>
        <StatusPill status={request.status} label={statusLabel('request', request.status)} />
      </header>

      <section className="cp-card agent-detail-card">
        <div className="cp-card__head">
          <div>
            <h2>Informations de la demande</h2>
            <p>Fiche complète du besoin transmis par le client.</p>
          </div>
        </div>
        <div className="cp-card__body">
          <table className="agent-fiche agent-fiche--detail">
            <tbody>
              <tr><th>Référence</th><td>{request.reference}</td><th>Statut</th><td>{statusLabel('request', request.status)}</td></tr>
              <tr><th>Secteur d’activité</th><td>{request.categoryName ?? 'Non précisé'}</td><th>Lieu</th><td>{request.location}</td></tr>
              <tr><th>Budget indicatif</th><td>{request.budgetFcfa ? formatFcfa(request.budgetFcfa) : '—'}</td><th>Dates souhaitées</th><td>
                {request.desiredStartDate ? formatDate(request.desiredStartDate) : '—'} → {request.desiredEndDate ? formatDate(request.desiredEndDate) : '—'}
              </td></tr>
              <tr><th>Client</th><td>{clientName(request)}</td><th>Téléphone de contact</th><td>{request.contactPhone ?? '—'}</td></tr>
              <tr><th>Agent en charge</th><td>{request.agentName ?? 'Non affecté'}</td><th>Dernière mise à jour</th><td>{formatDateTime(request.updatedAt ?? request.createdAt)}</td></tr>
              <tr><th>Contraintes particulières</th><td colSpan={3}>{request.constraintsText ?? 'Aucune contrainte signalée'}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="cp-card agent-detail-card">
        <div className="cp-card__head">
          <div>
            <h2>Description du besoin</h2>
            <p>Texte transmis par le client, sans modification.</p>
          </div>
        </div>
        <div className="cp-card__body">
          <p className="agent-description">{request.description}</p>
        </div>
      </section>

      <section className="cp-card agent-detail-card">
        <div className="cp-card__head">
          <div>
            <h2>Pièces jointes et images</h2>
            <p>{attachments.length} pièce(s) consultable(s).</p>
          </div>
        </div>
        <div className="cp-card__body">
          {attachments.length === 0 ? (
            <div className="cp-empty"><Paperclip size={26} />Aucune pièce jointe pour cette demande.</div>
          ) : (
            <div className="agent-attachments">
              {attachments.map((attachment) => (
                <AttachmentCard key={attachment.publicId} requestId={publicId} attachment={attachment} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="cp-card agent-detail-card">
        <div className="cp-card__head">
          <div>
            <h2>Mission liée</h2>
            <p>{missions.length > 0 ? `${missions.length} mission(s) rattachée(s) à cette demande.` : 'Aucune mission pour le moment.'}</p>
          </div>
        </div>
        <div className="cp-card__body">
          {missions.length === 0 ? (
            <div className="cp-empty"><FileSpreadsheet size={26} />Aucune mission n’est encore créée pour cette demande.</div>
          ) : (
            <div className="agent-missions">
              {missions.map((mission) => (
                <div key={mission.publicId} className="agent-mission-row">
                  <div>
                    <strong>Mission {mission.publicId}</strong>
                    <small>Montant : {formatFcfa(mission.amount)}</small>
                  </div>
                  <StatusPill status={mission.status} label={statusLabel('mission', mission.status)} />
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void openMission(mission.publicId)}>
                    <Eye size={13} /> Ouvrir
                  </button>
                </div>
              ))}
            </div>
          )}
          {missionError ? <div className="cp-alert cp-alert--error" style={{ marginTop: 10 }}>{missionError}</div> : null}
        </div>
      </section>

      <section className="cp-card agent-detail-card">
        <div className="cp-card__head">
          <div>
            <h2><Bot size={16} /> Résultats de l’analyse IA</h2>
            <p>Aide à la décision — l’agent conserve la décision finale.</p>
          </div>
          <div className="agent-analysis-actions">
            <span className="cp-hint"><ShieldCheck size={13} /> Aucune validation automatique</span>
            {!analysisBlockedMessage ? (
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={analysisLoading} onClick={() => void runAnalysis()}>
                <Bot size={14} /> {analysisLoading ? 'Analyse…' : analysisStarted ? 'Relancer l’analyse' : 'Démarrer l’analyse'}
              </button>
            ) : null}
          </div>
        </div>
        <div className="cp-card__body">
          {analysisBlockedMessage ? <div className="cp-alert cp-alert--warning">{analysisBlockedMessage}</div> : null}
          {analysisLoading ? <div className="cp-spinner"><i />Analyse du dossier en cours…</div> : null}
          {!analysisLoading && analysisError ? <div className="cp-alert cp-alert--error">{analysisError}</div> : null}
          {!analysisLoading && analysis ? (
            <>
              <div className="agent-analysis-score">
                <strong>{analysis.completeness}%</strong>
                <span>complétude estimée</span>
                <p>{analysis.summary}</p>
              </div>

              <div className="agent-analysis-grid">
                <div className="agent-analysis-block">
                  <h3><CheckCircle2 size={15} /> Informations vérifiées</h3>
                  {grouped.verified.length === 0 ? <p className="cp-hint">Aucun point vérifié.</p> : (
                    <ul>{grouped.verified.map((f) => <li key={f.id}>{f.message}</li>)}</ul>
                  )}
                </div>
                <div className="agent-analysis-block agent-analysis-block--warn">
                  <h3><Info size={15} /> Éléments manquants</h3>
                  {grouped.missing.length === 0 ? <p className="cp-hint">Aucun élément manquant.</p> : (
                    <ul>{grouped.missing.map((f) => <li key={f.id}>{f.message}{f.suggestion ? <small>{f.suggestion}</small> : null}</li>)}</ul>
                  )}
                </div>
                <div className="agent-analysis-block agent-analysis-block--danger">
                  <h3><AlertTriangle size={15} /> Incohérences détectées</h3>
                  {grouped.inconsistencies.length === 0 ? <p className="cp-hint">Aucune incohérence détectée.</p> : (
                    <ul>{grouped.inconsistencies.map((f) => <li key={f.id}>{f.message}</li>)}</ul>
                  )}
                </div>
                <div className="agent-analysis-block">
                  <h3><FileText size={15} /> Corrections proposées</h3>
                  {grouped.corrections.length === 0 ? <p className="cp-hint">Aucune correction proposée.</p> : (
                    <ul>{grouped.corrections.map((f) => <li key={f.id}>{f.suggestion}<small>{f.message}</small></li>)}</ul>
                  )}
                </div>
              </div>

              <div className="agent-analysis-providers">
                <h3>Prestataires suggérés</h3>
                {analysis.providers.length === 0 ? <p className="cp-hint">Aucun prestataire suggéré.</p> : (
                  <div className="agent-analysis-providers__grid">
                    {analysis.providers.map((provider) => (
                      <article key={provider.publicId} className="agent-analysis-provider">
                        <div>
                          <strong>{provider.name}</strong>
                          <span>{provider.matchScore}%</span>
                        </div>
                        <small>{provider.yearsExperience ? `${provider.yearsExperience} an(s) d’expérience` : 'Expérience non renseignée'}{provider.areas.length ? ` · ${provider.areas.slice(0, 3).join(', ')}` : ''}</small>
                        {provider.reasons.length > 0 ? <ul>{provider.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul> : null}
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <div className="agent-analysis-foot">
                <span className="cp-hint">{analysis.disclaimer}</span>
                <button
                  type="button"
                  className="cp-btn cp-btn--primary cp-btn--sm"
                  onClick={() => navigate('/espace-agent/assistance-ia', { state: { requestPublicId: publicId } })}
                >
                  <Bot size={14} /> Ouvrir dans l’assistance IA
                </button>
              </div>
            </>
          ) : null}
        </div>
      </section>

      <section className="cp-card agent-detail-card">
        <div className="cp-card__head">
          <div>
            <h2>Historique des statuts</h2>
            <p>Chaque changement avec sa date, son heure et son auteur.</p>
          </div>
        </div>
        <div className="cp-card__body">
          {history.length === 0 ? (
            <div className="cp-empty">Historique non encore disponible.</div>
          ) : (
            <ol className="agent-history">
              {history.map((entry, index) => (
                <li key={entry.id ?? index} className={index === history.length - 1 ? 'is-current' : ''}>
                  <StatusPill status={entry.toStatus} label={statusLabel('request', entry.toStatus)} />
                  <div>
                    <small>{formatDateTime(entry.createdAt)} · {entry.actorName ?? 'Système'}</small>
                    {entry.reason ? <p>{entry.reason}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      {missionPreview || missionLoading ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => { setMissionPreview(null); setMissionLoading(false); }}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Aperçu de la mission" onClick={(e) => e.stopPropagation()}>
            <div className="cp-modal__head">
              <div>
                <h2>Aperçu de la mission</h2>
                <small>Informations essentielles sans quitter la demande</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => { setMissionPreview(null); setMissionLoading(false); }} aria-label="Fermer">
                <X size={16} />
              </button>
            </div>
            <div className="cp-modal__body">
              {missionLoading ? <div className="cp-spinner"><i />Chargement de la mission…</div> : null}
              {missionPreview ? (
                <table className="agent-fiche">
                  <tbody>
                    <tr><th>Référence</th><td>{missionPreview.publicId}</td></tr>
                    <tr><th>Objet</th><td>{missionPreview.title ?? '—'}</td></tr>
                    <tr><th>Prestataire</th><td>{`${missionPreview.providerFirstName ?? ''} ${missionPreview.providerLastName ?? ''}`.trim() || missionPreview.providerPublicId}</td></tr>
                    <tr><th>Montant</th><td>{formatFcfa(missionPreview.amount)}</td></tr>
                    <tr><th>Acompte</th><td>{formatFcfa(missionPreview.depositAmount)}</td></tr>
                    <tr><th>Statut</th><td><StatusPill status={missionPreview.status} label={statusLabel('mission', missionPreview.status)} /></td></tr>
                    <tr><th>Début / fin</th><td>{missionPreview.startDate ? formatDate(missionPreview.startDate) : '—'} → {missionPreview.endDate ? formatDate(missionPreview.endDate) : '—'}</td></tr>
                  </tbody>
                </table>
              ) : null}
              {missionError ? <div className="cp-alert cp-alert--error">{missionError}</div> : null}
            </div>
            <div className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => { setMissionPreview(null); setMissionLoading(false); }}>
                Retour à la demande
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
