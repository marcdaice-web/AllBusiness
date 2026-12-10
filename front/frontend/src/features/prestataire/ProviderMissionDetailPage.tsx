// Détail d'une mission côté prestataire : consultation complète, ordre de mission
// PDF intégré, acceptation avec signature manuscrite, rejet motivé et exécution.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, CheckCircle2, Download, FileText, MapPin, Play, Send, Upload, XCircle,
} from 'lucide-react';
import { apiBlobUrl, ApiError } from '../../api/client';
import { kycApi, missionsApi, supportApi, type MissionDetail } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Input, Modal, Spinner, Textarea } from '../../components/ui';
import { formatDate, formatDateTime, formatFcfa, statusLabel } from '../../common/format';
import { SignaturePad } from './SignaturePad';
import './prestataire.css';

function clientLabel(m: MissionDetail): string {
  const name = [m.clientFirstName, m.clientLastName].filter(Boolean).join(' ').trim();
  return m.clientBusinessName || name || 'Client ALL BUSINESS';
}

export function ProviderMissionDetailPage() {
  const { publicId = '' } = useParams<{ publicId: string }>();
  const { user } = useAuth();
  const [mission, setMission] = useState<MissionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  const [acceptOpen, setAcceptOpen] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [signature, setSignature] = useState<string | null>(null);
  const [signatureName, setSignatureName] = useState('');
  const [declineReason, setDeclineReason] = useState('');
  const [actionError, setActionError] = useState('');

  const [startOpen, setStartOpen] = useState(false);
  const [startNote, setStartNote] = useState('');
  const [progressOpen, setProgressOpen] = useState(false);
  const [progressNote, setProgressNote] = useState('');
  const [progressFile, setProgressFile] = useState<File | null>(null);
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueNote, setIssueNote] = useState('');
  const [finalOpen, setFinalOpen] = useState(false);
  const [finalNote, setFinalNote] = useState('');
  const [finalFile, setFinalFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    try {
      setMission(await missionsApi.get(publicId));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Mission introuvable.');
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!info) return; const t = window.setTimeout(() => setInfo(''), 2000); return () => window.clearTimeout(t); }, [info]);

  useEffect(() => {
    let revoked: string | null = null;
    let alive = true;
    setPdfUrl(null);
    void (async () => {
      try {
        const url = await apiBlobUrl(`/missions/${publicId}/order.pdf`, 'application/pdf');
        if (!alive) { URL.revokeObjectURL(url); return; }
        revoked = url;
        setPdfUrl(url);
      } catch {
        /* L'ordre n'est pas encore disponible : le bouton de téléchargement reste proposé. */
      }
    })();
    return () => {
      alive = false;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [publicId, mission?.orders?.length]);

  useEffect(() => {
    if (user) {
      setSignatureName((current) => current || `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim());
    }
  }, [user]);

  const latestOrder = useMemo(() => {
    if (!mission?.orders?.length) return null;
    return [...mission.orders].sort((a, b) => b.version - a.version)[0];
  }, [mission]);

  const act = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setActionError('');
    setInfo('');
    try {
      await fn();
      setInfo(message);
      await load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Action refusée par le serveur.');
    } finally {
      setBusy(false);
    }
  };

  const accept = async () => {
    if (!signatureName.trim() || signatureName.trim().length < 3) {
      setActionError('Indiquez votre nom complet (au moins 3 caractères).');
      return;
    }
    await act(
      () => missionsApi.signAndAccept(publicId, signatureName.trim(), signature ?? undefined),
      'Mission acceptée et ordre signé. Le document a été transmis au responsable des opérations.',
    );
    setAcceptOpen(false);
    setSignature(null);
  };

  const decline = async () => {
    if (declineReason.trim().length < 5) {
      setActionError('Le motif du rejet est obligatoire (5 caractères minimum).');
      return;
    }
    await act(
      () => missionsApi.respond(publicId, 'decline', declineReason.trim()),
      'Mission rejetée. Le motif a été transmis au responsable des opérations.',
    );
    setDeclineOpen(false);
    setDeclineReason('');
  };

  const sendEvidence = async (kind: 'progress' | 'issue' | 'end_proof', note: string, file: File | null) => {
    let storedFileId: string | undefined;
    if (file) storedFileId = (await kycApi.uploadDocument(file, 'mission_evidence')).filePublicId;
    return missionsApi.addEvidence(publicId, { kind, ...(note ? { note } : {}), ...(storedFileId ? { storedFileId } : {}) });
  };

  const startMission = async () => {
    await act(() => missionsApi.start(publicId, startNote || undefined), 'Démarrage signalé.');
    setStartOpen(false);
    setStartNote('');
  };

  const addProgress = async () => {
    if (!progressNote.trim() && !progressFile) {
      setActionError('Ajoutez une observation ou un justificatif.');
      return;
    }
    await act(
      () => sendEvidence('progress', progressNote.trim(), progressFile),
      'État d’avancement enregistré.',
    );
    setProgressOpen(false);
    setProgressNote('');
    setProgressFile(null);
  };

  const submitFinal = async () => {
    if (finalNote.trim().length < 10) {
      setActionError('Décrivez le travail réalisé (10 caractères minimum).');
      return;
    }
    setBusy(true);
    setActionError('');
    setInfo('');
    try {
      await sendEvidence('end_proof', finalNote.trim(), finalFile);
      await missionsApi.end(publicId);
      setInfo('Rapport final transmis. La mission attend la confirmation du client.');
      setFinalOpen(false);
      setFinalNote('');
      setFinalFile(null);
      await load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Envoi du rapport final impossible.');
    } finally {
      setBusy(false);
    }
  };

  const declareIncident = async () => {
    if (issueNote.trim().length < 5) {
      setActionError('Décrivez l’incident (5 caractères minimum).');
      return;
    }
    setBusy(true);
    setActionError('');
    setInfo('');
    try {
      await supportApi.createTicket({
        subject: `Incident mission ${publicId}`,
        description: issueNote.trim(),
        ...(publicId ? { missionPublicId: publicId } : {}),
      });
      if (['in_progress', 'on_hold', 'evidence_submitted'].includes(mission?.status ?? '')) {
        await sendEvidence('issue', issueNote.trim(), null);
      }
      setInfo('Incident déclaré. Le responsable des opérations et l’assistance sont prévenus.');
      setIssueOpen(false);
      setIssueNote('');
      await load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Déclaration de l’incident impossible.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner label="Chargement de la mission…" />;
  if (error || !mission) return <Alert kind="error">{error || 'Mission introuvable.'}</Alert>;

  const st = mission.status;
  const isReceived = st === 'order_sent';
  const isRejected = st === 'refused';
  const canExecute = ['accepted', 'deposit_pending', 'in_progress', 'on_hold', 'evidence_submitted'].includes(st);
  const orderContent = latestOrder?.content;
  const deposit = mission.schedules?.find((s) => s.kind === 'deposit');
  const balance = mission.schedules?.find((s) => s.kind === 'balance');
  const providerSigned = latestOrder?.providerSignedAt;
  const opsSigned = latestOrder?.opsSignedAt;

  return (
    <div className="pv-page">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <Link
          className="pv-back-link"
          to={{ pathname: '/missions', search: `?bucket=${isReceived ? 'received' : isRejected ? 'rejected' : 'accepted'}` }}
          state={{ bucket: isReceived ? 'received' : isRejected ? 'rejected' : 'accepted' }}
        >
          <ArrowLeft size={15} /> Retour
        </Link>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: 'var(--cl-ink)' }}>
              {mission.publicId}
            </h1>
            <Badge status={st} label={statusLabel('mission', st)} />
          </div>
          <p className="pv-muted" style={{ marginTop: 4 }}>
            {mission.description || 'Prestation attribuée par ALL BUSINESS'}
          </p>
        </div>
      </div>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}
      {actionError ? <Alert kind="error">{actionError}</Alert> : null}

      {isReceived ? (
        <div className="pv-card" style={{ borderColor: 'var(--cl-primary)' }}>
          <div className="pv-card__head"><h2>Votre décision</h2><small>Ordre reçu le {formatDate(mission.createdAt)}</small></div>
          <p className="pv-text">
            Examinez le client, la prestation, le lieu, les conditions et l’ordre de mission PDF ci-dessous.
            L’acceptation ouvre l’étape de signature ; le rejet exige un motif et ne demande aucune signature.
          </p>
          <div className="pv-row" style={{ marginTop: 12 }}>
            <Button onClick={() => { setActionError(''); setAcceptOpen(true); }}>
              <CheckCircle2 size={15} /> Accepter et signer
            </Button>
            <Button variant="danger" onClick={() => { setActionError(''); setDeclineOpen(true); }}>
              <XCircle size={15} /> Rejeter la mission
            </Button>
          </div>
        </div>
      ) : null}

      {isRejected ? (
        <Alert kind="error">
          Mission rejetée{mission.refuseReason ? ` — motif : ${mission.refuseReason}` : ''}. Consultation en lecture seule.
        </Alert>
      ) : null}

      {canExecute ? (
        <div className="pv-card">
          <div className="pv-card__head"><h2>Exécution de la mission</h2><small>Statut : {statusLabel('mission', st)}</small></div>
          <p className="pv-text">
            {st === 'deposit_pending'
              ? 'Le démarrage reste bloqué jusqu’à la confirmation de l’acompte par le responsable financier.'
              : ['accepted'].includes(st)
                ? 'Votre ordre est signé. Les validations opérationnelles et financières restent obligatoires avant le démarrage.'
                : 'Renseignez l’avancement, joignez vos justificatifs et soumettez votre rapport final.'}
          </p>
          <div className="pv-row" style={{ marginTop: 12 }}>
            {['accepted', 'deposit_pending'].includes(st) ? (
              <Button disabled={busy || st === 'deposit_pending'} onClick={() => { setActionError(''); setStartOpen(true); }}>
                <Play size={15} /> Démarrer la mission
              </Button>
            ) : null}
            {st === 'in_progress' ? (
              <>
                <Button variant="secondary" onClick={() => { setActionError(''); setProgressOpen(true); }}>
                  <Upload size={15} /> État d’avancement
                </Button>
                <Button variant="secondary" onClick={() => { setActionError(''); setFinalOpen(true); }}>
                  <FileText size={15} /> Rapport final
                </Button>
              </>
            ) : null}
            <Button variant="danger" onClick={() => { setActionError(''); setIssueOpen(true); }}>
              <AlertTriangle size={15} /> Signaler un incident / retard
            </Button>
          </div>
        </div>
      ) : null}

      <div className="pv-detail">
        <div className="pv-detail__main">
          <section className="pv-card">
            <div className="pv-card__head"><h2>Informations du client</h2></div>
            <div className="pv-kv">
              <div><span>Client</span><strong>{clientLabel(mission)}</strong></div>
              <div><span>Téléphone</span><strong>{mission.clientPhone || '—'}</strong></div>
              <div><span>E-mail</span><strong>{mission.clientEmail || '—'}</strong></div>
              <div><span>Référence demande</span><strong>{mission.requestReference || mission.requestPublicId || '—'}</strong></div>
            </div>
          </section>

          <section className="pv-card">
            <div className="pv-card__head"><h2>Nature de la prestation</h2></div>
            <div className="pv-kv">
              <div><span>Prestation</span><strong>{orderContent?.service?.title || mission.title || '—'}</strong></div>
              <div><span>Montant convenu</span><strong>{formatFcfa(mission.amount)}</strong></div>
              <div><span>Commission ALL BUSINESS ({mission.commissionRatePct} %)</span><strong>{formatFcfa(mission.commission?.estimatedCommission ?? Math.round((mission.amount * mission.commissionRatePct) / 100))}</strong></div>
              <div><span>Net prestataire</span><strong>{formatFcfa(mission.commission?.estimatedProviderNet ?? mission.amount - Math.round((mission.amount * mission.commissionRatePct) / 100))}</strong></div>
              <div><span>Lieu d’intervention</span><strong><MapPin size={13} /> {orderContent?.location || mission.location || '—'}</strong></div>
              <div><span>Période prévue</span><strong>{formatDate(orderContent?.dates?.start ?? mission.startDate)} → {formatDate(orderContent?.dates?.end ?? mission.endDate)}</strong></div>
            </div>
            <h3 style={{ margin: '16px 0 6px', fontSize: 13 }}>Description détaillée</h3>
            <p className="pv-text">{orderContent?.service?.description || mission.description || 'Aucune description complémentaire.'}</p>
          </section>

          <section className="pv-card">
            <div className="pv-card__head"><h2>Conditions de réalisation</h2></div>
            <div className="pv-kv">
              <div><span>Conditions de démarrage</span><strong style={{ whiteSpace: 'pre-wrap' }}>{orderContent?.startConditions || 'Acompte confirmé et ordre signé.'}</strong></div>
              <div><span>Obligations</span><strong style={{ whiteSpace: 'pre-wrap' }}>{orderContent?.obligations || 'Exécuter la prestation avec diligence et fournir les preuves.'}</strong></div>
              <div><span>Modalités de paiement</span><strong style={{ whiteSpace: 'pre-wrap' }}>{orderContent?.paymentTerms || 'Acompte puis solde après confirmation.'}</strong></div>
              <div><span>Clôture</span><strong style={{ whiteSpace: 'pre-wrap' }}>{orderContent?.closureConditions || 'Confirmation du client ou délai de confirmation écoulé.'}</strong></div>
              <div><span>Incidents</span><strong style={{ whiteSpace: 'pre-wrap' }}>{orderContent?.incidentTerms || 'Signaler tout incident depuis cet espace.'}</strong></div>
            </div>
          </section>

          <section className="pv-card">
            <div className="pv-card__head"><h2>Échéancier</h2></div>
            <ul className="pv-list">
              <li><span>Acompte requis</span><strong>{formatFcfa(deposit?.amount ?? mission.depositAmount)}</strong></li>
              <li><span>Solde</span><strong>{formatFcfa(balance?.amount ?? Math.max(0, mission.amount - mission.depositAmount))}</strong></li>
            </ul>
          </section>

          <section className="pv-card">
            <div className="pv-card__head"><h2>Documents associés</h2><small>{mission.evidences.length} justificatif(s)</small></div>
            {mission.evidences.length === 0 ? (
              <div className="pv-empty">Aucun document déposé pour le moment.</div>
            ) : (
              <div className="pv-activity">
                {mission.evidences.map((ev, index) => (
                  <div className="pv-doc" key={`${ev.createdAt}-${index}`}>
                    <span className="pv-doc__icon"><FileText size={15} /></span>
                    <div className="pv-doc__body">
                      <b>{ev.originalName || `Justificatif ${ev.kind}`}</b>
                      <small>{formatDateTime(ev.createdAt)} · {ev.note || 'Sans observation'}</small>
                    </div>
                    {ev.filePublicId ? (
                      <button
                        type="button"
                        className="pv-action"
                        onClick={() => void kycApi.downloadFile(ev.filePublicId!, ev.originalName || 'justificatif')}
                      >
                        <Download size={13} /> Ouvrir
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="pv-detail__side">
          <section className="pv-card">
            <div className="pv-card__head"><h2>Ordre de mission</h2></div>
            <div className="pv-pdf">
              <div className="pv-pdf__bar">
                <b>Version {latestOrder?.version ?? '—'}</b>
                <button type="button" className="pv-action" onClick={() => void missionsApi.downloadOrderPdf(mission.publicId)}>
                  <Download size={13} /> Télécharger
                </button>
              </div>
              {pdfUrl ? (
                <iframe src={pdfUrl} title={`Ordre de mission ${mission.publicId}`} />
              ) : (
                <div className="pv-pdf__fallback">
                  L’aperçu intégré n’est pas encore disponible pour ce document.
                  Utilisez « Télécharger » pour consulter l’ordre de mission PDF.
                </div>
              )}
            </div>
          </section>

          <section className="pv-card">
            <div className="pv-card__head"><h2>Signatures</h2><small>Version conservée</small></div>
            <ul className="pv-list">
              <li>
                <span>Prestataire</span>
                <strong>{providerSigned ? `${latestOrder?.providerSignerName || 'Signé'} · ${formatDateTime(providerSigned)}` : 'En attente'}</strong>
              </li>
              <li>
                <span>Responsable des opérations</span>
                <strong>{opsSigned ? `${latestOrder?.opsSignerName || 'Signé'} · ${formatDateTime(opsSigned)}` : 'En attente'}</strong>
              </li>
            </ul>
            {latestOrder?.providerSignatureImage ? (
              <div style={{ marginTop: 10 }}>
                <span className="pv-muted">Votre signature manuscrite</span>
                <img
                  src={latestOrder.providerSignatureImage}
                  alt="Signature manuscrite du prestataire"
                  style={{ width: '100%', maxWidth: 260, border: '1px solid var(--cl-line)', borderRadius: 10, background: '#fff', marginTop: 6 }}
                />
              </div>
            ) : null}
            {latestOrder?.opsSignatureImage ? (
              <div style={{ marginTop: 10 }}>
                <span className="pv-muted">Signature des opérations</span>
                <img
                  src={latestOrder.opsSignatureImage}
                  alt="Signature du responsable des opérations"
                  style={{ width: '100%', maxWidth: 260, border: '1px solid var(--cl-line)', borderRadius: 10, background: '#fff', marginTop: 6 }}
                />
              </div>
            ) : null}
          </section>

          <section className="pv-card">
            <div className="pv-card__head"><h2>Suivi</h2><Link className="pv-action" to="/support">Assistance</Link></div>
            <ol className="timeline">
              {(mission.history ?? []).map((h, index) => (
                <li key={`${h.createdAt}-${index}`}>
                  <Badge status={h.toStatus} label={statusLabel('mission', h.toStatus)} />
                  <small>{formatDateTime(h.createdAt)}{h.reason ? ` — ${h.reason}` : ''}</small>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      {isRejected && mission.refuseReason ? (
        <section className="pv-card">
          <div className="pv-card__head"><h2>Motif du rejet</h2></div>
          <p className="pv-text">{mission.refuseReason}</p>
        </section>
      ) : null}

      <Modal open={acceptOpen} title="Accepter et signer l’ordre de mission" onClose={() => setAcceptOpen(false)}>
        {actionError ? <Alert kind="error">{actionError}</Alert> : null}
        <p className="pv-muted" style={{ marginTop: 0 }}>
          Le tracé ci-dessous constitue votre signature électronique. Il sera conservé avec votre nom, la date et
          l’heure, puis transmis au responsable des opérations pour sa propre signature.
        </p>
        <Input label="Nom et prénom du signataire" value={signatureName} onChange={setSignatureName} required />
        <SignaturePad onChange={setSignature} disabled={busy} />
        <div className="pv-row" style={{ marginTop: 14 }}>
          <Button disabled={busy || signatureName.trim().length < 3} onClick={() => void accept()}>
            <CheckCircle2 size={15} /> Confirmer et transmettre
          </Button>
          <Button variant="secondary" onClick={() => setAcceptOpen(false)}>Annuler</Button>
        </div>
      </Modal>

      <Modal open={declineOpen} title="Rejeter la mission" onClose={() => setDeclineOpen(false)}>
        {actionError ? <Alert kind="error">{actionError}</Alert> : null}
        <Textarea
          label="Motif du rejet (obligatoire)"
          value={declineReason}
          onChange={setDeclineReason}
          rows={4}
          placeholder="Expliquez pourquoi vous ne pouvez pas réaliser cette mission…"
        />
        <p className="pv-muted">Aucune signature ne vous sera demandée. Le motif est transmis au responsable des opérations.</p>
        <div className="pv-row">
          <Button variant="danger" disabled={busy || declineReason.trim().length < 5} onClick={() => void decline()}>
            <XCircle size={15} /> Confirmer le rejet
          </Button>
          <Button variant="secondary" onClick={() => setDeclineOpen(false)}>Annuler</Button>
        </div>
      </Modal>

      <Modal open={startOpen} title="Démarrer la mission" onClose={() => setStartOpen(false)}>
        {actionError ? <Alert kind="error">{actionError}</Alert> : null}
        <Textarea label="Observation de démarrage (facultatif)" value={startNote} onChange={setStartNote} rows={3} />
        <div className="pv-row">
          <Button disabled={busy} onClick={() => void startMission()}><Play size={15} /> Démarrer</Button>
          <Button variant="secondary" onClick={() => setStartOpen(false)}>Annuler</Button>
        </div>
      </Modal>

      <Modal open={progressOpen} title="État d’avancement" onClose={() => setProgressOpen(false)}>
        {actionError ? <Alert kind="error">{actionError}</Alert> : null}
        <Textarea label="Observation" value={progressNote} onChange={setProgressNote} rows={4} placeholder="Étapes réalisées, difficultés rencontrées…" />
        <label className="field">
          <span>Photo ou justificatif (facultatif)</span>
          <input type="file" accept="image/*,application/pdf" onChange={(e) => setProgressFile(e.target.files?.[0] ?? null)} />
        </label>
        <div className="pv-row">
          <Button disabled={busy} onClick={() => void addProgress()}><Send size={15} /> Enregistrer</Button>
          <Button variant="secondary" onClick={() => setProgressOpen(false)}>Annuler</Button>
        </div>
      </Modal>

      <Modal open={finalOpen} title="Rapport final" onClose={() => setFinalOpen(false)}>
        {actionError ? <Alert kind="error">{actionError}</Alert> : null}
        <Textarea
          label="Travail réalisé (obligatoire)"
          value={finalNote}
          onChange={setFinalNote}
          rows={5}
          placeholder="Décrivez la prestation réalisée, les livrables et les éventuelles réserves…"
        />
        <label className="field">
          <span>Justificatif final (photo, PDF…)</span>
          <input type="file" accept="image/*,application/pdf" onChange={(e) => setFinalFile(e.target.files?.[0] ?? null)} />
        </label>
        <p className="pv-muted">La mission passera en attente de confirmation du client, puis sera clôturée.</p>
        <div className="pv-row">
          <Button disabled={busy} onClick={() => void submitFinal()}><Send size={15} /> Soumettre le rapport</Button>
          <Button variant="secondary" onClick={() => setFinalOpen(false)}>Annuler</Button>
        </div>
      </Modal>

      <Modal open={issueOpen} title="Signaler un incident ou un retard" onClose={() => setIssueOpen(false)}>
        {actionError ? <Alert kind="error">{actionError}</Alert> : null}
        <Textarea
          label="Description de l’incident"
          value={issueNote}
          onChange={setIssueNote}
          rows={4}
          placeholder="Nature du problème, impact sur les délais, pièces à fournir…"
        />
        <p className="pv-muted">L’incident ouvre un suivi dans « Incidents et assistance » et prévient le responsable des opérations.</p>
        <div className="pv-row">
          <Button variant="danger" disabled={busy || issueNote.trim().length < 5} onClick={() => void declareIncident()}>
            <AlertTriangle size={15} /> Déclarer
          </Button>
          <Button variant="secondary" onClick={() => setIssueOpen(false)}>Annuler</Button>
        </div>
      </Modal>
    </div>
  );
}
