// KYC — dépôt du dossier (client/prestataire) et examen par l'agent habilité (§6).
// Un refus ou une demande de compléments EXIGE un motif (R7).
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { kycApi, type KycCase } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Spinner, DataTable } from '../../components/ui';
import { statusLabel, KYC_STATUS_LABELS, formatDateTime } from '../../common/format';

export function KycPage() {
  const { can, permissions } = useAuth();
  const canQueue = permissions.includes('kyc.view_queue');
  const canReview = permissions.includes('kyc.review');
  const canSubmit = permissions.includes('kyc.submit');

  const [myCase, setMyCase] = useState<KycCase | null>(null);
  const [queue, setQueue] = useState<KycCase[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [docType, setDocType] = useState('cni');
  const [caseDetail, setCaseDetail] = useState<{ case: KycCase; detail: Record<string, unknown> } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const tasks: Promise<unknown>[] = [];
      if (canSubmit) tasks.push(kycApi.me().then(setMyCase).catch(() => setMyCase(null)));
      if (canQueue) tasks.push(kycApi.queue({ status: 'pending' }).then(setQueue));
      await Promise.all(tasks);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Dossier indisponible.');
    } finally {
      setLoading(false);
    }
  }, [canQueue, canSubmit]);

  useEffect(() => { void load(); }, [load]);

  const submitCase = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await kycApi.submit({ accountType: 'provider', documents: [{ documentType: docType }] });
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Soumission refusée.');
    } finally {
      setSubmitting(false);
    }
  };

  const decide = async (publicId: string, decision: string, reason?: string) => {
    setError('');
    try {
      await kycApi.decide(publicId, decision, reason);
      setError('Décision enregistrée et journalisée.');
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Décision refusée.');
    }
  };

  if (loading) return <Spinner label="Chargement du volet KYC…" />;

  return (
    <>
      <PageHeader title="Conformité KYC" subtitle="Dossiers de connaissance client — versions non écrasées, décisions tracées (§6)." />
      {error ? <Alert kind="info">{error}</Alert> : null}

      {canSubmit ? (
        <section className="card">
          <h2>Mon dossier</h2>
          {myCase ? (
            <div className="detail-grid">
              <p><span>Statut</span><Badge status={myCase.status} label={KYC_STATUS_LABELS[myCase.status] ?? myCase.status} /></p>
              <p><span>Version en examen</span><strong>v{myCase.currentVersion}</strong></p>
              {myCase.decisionReason ? <p><span>Motif</span><strong>{myCase.decisionReason}</strong></p> : null}
            </div>
          ) : (
            <Empty>Aucun dossier — déposez-le pour recevoir des missions (R1 : mission sans dossier KYC validé = interdite).</Empty>
          )}
          {['rejected', 'awaiting_documents'].some((s) => myCase?.status !== s) || !myCase ? (
            <form onSubmit={submitCase} className="row-form">
              <Input label="Type de document fourni" value={docType} onChange={setDocType} />
              <Button type="submit" disabled={submitting}>{submitting ? 'Envoi…' : 'Soumettre / rouvrir le dossier'}</Button>
            </form>
          ) : (
            <p className="card-note">Le dossier attend des compléments : déposez une nouvelle version après correction.</p>
          )}
        </section>
      ) : null}

      {canQueue ? (
        <section className="card">
          <h2>File d'examen ({queue.length})</h2>
          {queue.length === 0 ? <Empty>File vide — tous les dossiers sont traités.</Empty> : (
            <DataTable
              columns={[
                { key: 'user', header: 'Dossier' },
                { key: 'status', header: 'Statut' },
                { key: 'version', header: 'Version' },
                { key: 'a', header: 'Actions' },
              ]}
              rows={queue.map((c) => [
                c.user_public_id ?? c.userPublicId ?? c.publicId,
                <Badge status={c.status} label={KYC_STATUS_LABELS[c.status] ?? c.status} />,
                `v${c.currentVersion}`,
                <span>
                  <Button onClick={() => void decide(c.publicId, 'approved')}>Valider</Button>
                  <Button variant="danger" onClick={() => void decide(c.publicId, 'rejected', 'Documents non conformes — voir pièce jointe')}>Refuser</Button>
                  <Button variant="ghost" onClick={() => void decide(c.publicId, 'awaiting_documents', 'Compléments demandés (justificatif ressenti récent)')}>Compléments</Button>
                </span>,
              ])}
            />
          )}
        </section>
      ) : null}

      {canReview ? <p className="card-note">Chaque décision est journalisée : version, motif, agent — l'historique des versions n'est jamais écrasé (§6).</p> : null}
    </>
  );
}
