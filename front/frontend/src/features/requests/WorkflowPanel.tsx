// Circuit de validation du dossier : agent → opérations → finance.
// Signature électronique à chaque étape, notification automatique du responsable
// suivant ; le rejet exige un motif. Aucune validation automatique.
import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, FileSignature, ShieldCheck, X } from 'lucide-react';
import { ApiError } from '../../api/client';
import { requestsApi, type RequestWorkflow } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Empty, Modal, Spinner, Textarea } from '../../components/ui';
import { formatDateTime } from '../../common/format';

const ACTION_LABEL: Record<string, string> = {
  transmit: 'Transmis',
  validate: 'Validé',
  reject: 'Rejeté',
};

export function WorkflowPanel({
  requestPublicId,
  onUpdated,
}: {
  requestPublicId: string;
  onUpdated?: () => void;
}) {
  const { can } = useAuth();
  const [workflow, setWorkflow] = useState<RequestWorkflow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setWorkflow(await requestsApi.getWorkflow(requestPublicId));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Circuit de validation indisponible.');
    } finally {
      setLoading(false);
    }
  }, [requestPublicId]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (action: 'transmit' | 'validate' | 'reject', withNote?: string) => {
    if (!workflow?.nextStage) return;
    setBusy(true);
    setError('');
    try {
      const res = await requestsApi.submitWorkflow(requestPublicId, {
        stage: workflow.nextStage,
        action,
        ...(withNote?.trim() ? { note: withNote.trim() } : {}),
      });
      setNotice(
        action === 'reject'
          ? 'Dossier rejeté. Les responsables et le client ont été notifiés.'
          : `Dossier signé et ${action === 'transmit' ? 'transmis' : 'validé'} — étape suivante : ${res.nextStage ?? 'circuit terminé'}.`,
      );
      setRejectOpen(false);
      setNote('');
      await load();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action impossible sur ce dossier.');
    } finally {
      setBusy(false);
    }
  };

  const stage = workflow?.nextStage;
  const canAct =
    stage === 'agent_review' || stage === 'ops_review'
      ? can('request.update') || can('request.assign')
      : stage === 'finance_review'
        ? can('payment.validate') || can('payment.view_all')
        : false;

  const actionLabel =
    stage === 'agent_review'
      ? 'Signer et transmettre aux opérations'
      : stage === 'ops_review'
        ? 'Valider et transmettre au responsable financier'
        : 'Valider le dossier';

  return (
    <section className="card">
      <h2 className="request-section-title">
        Circuit de validation
        <Badge status="neutral" label={workflow?.nextStageLabel ? `Étape : ${workflow.nextStageLabel}` : 'Terminé'} />
      </h2>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {notice ? <Alert kind="success">{notice}</Alert> : null}
      {loading ? <Spinner label="Chargement du circuit…" /> : null}

      {!loading && workflow ? (
        <>
          {workflow.steps.length === 0 ? (
            <Empty>Le dossier n’a pas encore été signé par l’agent du centre d’appels.</Empty>
          ) : (
            <ol className="workflow-steps">
              {workflow.steps.map((step, index) => (
                <li key={`${step.stage}-${index}`} className={`workflow-step${step.action === 'reject' ? ' is-rejected' : ''}`}>
                  <span className="workflow-step__dot">
                    {step.action === 'reject' ? <X size={13} /> : <CheckCircle2 size={13} />}
                  </span>
                  <div>
                    <strong>{step.stageLabel} · {ACTION_LABEL[step.action] ?? step.action}</strong>
                    <small>{step.actorName || step.actorPublicId} · {formatDateTime(step.createdAt)}</small>
                    {step.note ? <p>{step.note}</p> : null}
                    <code title="Empreinte de signature électronique">Signature {step.signatureHash.slice(0, 16)}…</code>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {workflow.rejected ? (
            <Alert kind="error">Ce dossier a été rejeté : aucune transmission supplémentaire n’est possible.</Alert>
          ) : null}

          {!workflow.rejected && stage && canAct ? (
            <div className="workflow-actions">
              <Button variant="primary" onClick={() => void submit(stage === 'agent_review' ? 'transmit' : 'validate')} disabled={busy}>
                <FileSignature size={15} /> {busy ? 'Signature…' : actionLabel}
              </Button>
              <Button variant="danger" onClick={() => { setRejectOpen(true); setNote(''); }} disabled={busy}>
                <X size={15} /> Rejeter
              </Button>
            </div>
          ) : null}

          {!workflow.rejected && stage && !canAct ? (
            <p className="card-note" style={{ marginBottom: 0 }}>
              <ShieldCheck size={13} /> Seul le responsable de l’étape « {workflow.nextStageLabel} » peut signer.
            </p>
          ) : null}

          {!stage && !workflow.rejected ? (
            <p className="card-note" style={{ marginBottom: 0 }}>
              <ArrowRight size={13} /> Circuit terminé : le dossier a été validé par les trois niveaux.
            </p>
          ) : null}
        </>
      ) : null}

      <Modal open={rejectOpen} title="Rejeter le dossier" onClose={() => setRejectOpen(false)}>
        <Textarea label="Motif du rejet (obligatoire)" value={note} onChange={setNote} required />
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={() => setRejectOpen(false)}>Annuler</Button>
          <Button variant="danger" disabled={busy || note.trim().length < 5} onClick={() => void submit('reject', note)}>
            Confirmer le rejet
          </Button>
        </div>
      </Modal>
    </section>
  );
}
