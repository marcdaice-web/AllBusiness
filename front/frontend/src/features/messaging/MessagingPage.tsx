// Messagerie SentDM -- ALL BUSINESS : envoi multi-canal, suivi de livraison.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import {
  messagingApi,
  type OptOutItem,
  type OutboxItem,
  type OutboxStatus,
  type SentTemplate,
  type MessagingConfig,
  type MessageChannel,
  type SendMessageResult,
} from '../../api/endpoints';
import { Alert, Badge, Button, Empty, Input, PageHeader, Select, Spinner } from '../../components/ui';
import { formatDateTime } from '../../common/format';

const STATUS_LABELS: Record<OutboxStatus, string> = {
  logged: 'Journalise (pas d-envoi)',
  queued: 'En file d-attente',
  sent: 'Remis au reseau',
  delivered: 'Livrée',
  read: 'Lu',
  failed: 'Echec',
  blocked: 'Bloque (compte)',
  filtered: 'Filtre (conformite)',
};

const STATUS_TONES: Record<OutboxStatus, 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  logged: 'neutral',
  queued: 'info',
  sent: 'info',
  delivered: 'success',
  read: 'success',
  failed: 'danger',
  blocked: 'danger',
  filtered: 'warning',
};

const CHANNEL_LABELS: Record<MessageChannel, string> = {
  auto: ' automatique (recommande)',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  rcs: 'RCS',
};

export function MessagingPage() {
  const [config, setConfig] = useState<MessagingConfig | null>(null);
  const [templates, setTemplates] = useState<SentTemplate[]>([]);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [optouts, setOptouts] = useState<OptOutItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [to, setTo] = useState('');
  const [channel, setChannel] = useState<MessageChannel>('auto');
  const [templateId, setTemplateId] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [parameters, setParameters] = useState('{}');
  const [sandbox, setSandbox] = useState(true);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendMessageResult | null>(null);
  const [sendError, setSendError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await messagingApi.config();
      setConfig(cfg);
      const [tpl, box, opts] = await Promise.all([
        cfg.configured ? messagingApi.templates().catch(() => [] as SentTemplate[]) : Promise.resolve([] as SentTemplate[]),
        messagingApi.outbox().catch(() => [] as OutboxItem[]),
        messagingApi.optouts().catch(() => [] as OptOutItem[]),
      ]);
      setTemplates(Array.isArray(tpl) ? tpl : []);
      setOutbox(Array.isArray(box) ? box : []);
      setOptouts(Array.isArray(opts) ? opts : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Service de messagerie indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const send = async () => {
    setSendError('');
    setResult(null);
    setSending(true);
    try {
      let params: Record<string, string> | undefined;
      const trimmed = parameters.trim();
      if (trimmed && trimmed !== '{}') {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        params = Object.fromEntries(
          Object.entries(parsed).map(([k, v]) => [k, String(v)]),
        );
      }
      const res = await messagingApi.send({
        to,
        channel,
        templateId: templateId.trim() || undefined,
        templateName: templateName.trim() || undefined,
        parameters: params,
        sandbox,
      });
      setResult(res);
      setTo('');
      await load();
    } catch (err) {
      setSendError(err instanceof ApiError ? err.message : 'Envoi refuse.');
    } finally {
      setSending(false);
    }
  };

  const checkStatus = async (publicId: string) => {
    try {
      const updated = await messagingApi.status(publicId);
      setOutbox((prev) => prev.map((m) => (m.publicId === publicId ? updated : m)));
    } catch {
      /* l-etat serveur reste la reference : la liste est recharger au prochain acce */
    }
  };

  if (loading) return <Spinner label="Chargement de la messagerie..." />;

  return (
    <>
      <PageHeader
        title="Messagerie -- SMS, WhatsApp & RCS"
        subtitle="Envoi par SentDM : routage multi-canal, modeles APPROUVÉES, conformite aux desabonnements et suivi de livraison (14)."
      />

      {error ? <Alert kind="error">{error}</Alert> : null}

      {!config?.configured ? (
        <Alert kind="warning">
          <strong>Canal SentDM non configure.</strong> La variable <code className="mono">SENT_DM_API_KEY</code> est
          absente de <code className="mono">backend/.env</code> : les messages sont <strong>journalises cote
          serveur</strong> et rien n-est transmis au destinataire. Renseignez la cle (et
          <code className="mono"> SENT_DM_WEBHOOK_SECRET</code> pour la confirmation de livraison), puis
          redemarrez le backend.
        </Alert>
      ) : (
        <Alert kind="info">
          Canal SentDM <strong>actif</strong>
          {config.webhookConfigured ? ' -- webhook de livraison configurée.' : ' -- webhook de livraison NON configurée : les livraisons ne seront pas confirmees automatiquement.'}
          {config.templateName ? ` Modele de notification : ${config.templateName}.` : ''}
        </Alert>
      )}

      <section className="card">
        <h2>Envoyer un message</h2>
        <p className="card-note">
          Un envoi exige un <strong>modele approuve</strong> dans SentDM (pas de texte libre hors conversation
          ouverte). Le numero est normalise au format international (+242...).
        </p>
        <Input label="Destinataire (numero international)" value={to} onChange={setTo} placeholder="+242061234567" required />
        <div className="row-form">
          <Select
            label="Canal"
            value={channel}
            onChange={(v) => setChannel((v || 'auto') as MessageChannel)}
            options={(config?.channels ?? (['auto', 'sms', 'whatsapp', 'rcs'] as MessageChannel[])).map((c) => ({
              value: c,
              label: CHANNEL_LABELS[c] ?? c,
            }))}
          />
          <Select
            label="Modele approuve"
            value={templateId}
            onChange={(v) => {
              setTemplateId(v);
              const found = templates.find((t) => t.id === v);
              setTemplateName(found ? found.name : '');
            }}
            options={templates.map((t) => ({ value: t.id, label: `${t.name} (${t.status})` }))}
            allowEmpty
            emptyLabel={templates.length ? '-- choisir un modele --' : 'Aucun modele disponible'}
          />
        </div>
        <Input label="Nom du modele (si connu)" value={templateName} onChange={setTemplateName} placeholder="welcome" />
        <div className="field">
          <label htmlFor="field-msg-params">Parametres du modele (JSON)</label>
          <textarea
            id="field-msg-params"
            rows={3}
            value={parameters}
            onChange={(e) => setParameters(e.target.value)}
            placeholder='{"title":"Mission assignee","body":"Votre mission MSI-2026-00001 est disponible."}'
          />
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem', marginBottom: 16 }}>
          <input type="checkbox" checked={sandbox} onChange={(e) => setSandbox(e.target.checked)} />
          Envoi simule (sandbox SentDM -- valide la demande sans remise reelle)
        </label>

        {sendError ? <Alert kind="error">{sendError}</Alert> : null}
        {result ? (
          <Alert kind={result.status === 'failed' || result.status === 'filtered' ? 'warning' : result.status === 'logged' ? 'info' : 'success'}>
            <strong>{STATUS_LABELS[result.status]}</strong> -- {result.note}
            {result.providerMessageId ? (
              <div className="mono" style={{ marginTop: 4 }}>identifiant fournisseur : {result.providerMessageId}</div>
            ) : null}
          </Alert>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
          <Button
            onClick={() => void send()}
            disabled={sending || !to.trim()}
            className="send-btn"
          >
            {sending ? (
              'Envoi...'
            ) : (
              <>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 16, height: 16, marginRight: 8 }} aria-hidden="true">
                  <path d="M22 2 11 13" />
                  <path d="M22 2 15 22l-4-9-9-4 20-7z" />
                </svg>
                Envoyer
              </>
            )}
          </Button>
        </div>
      </section>

      <section className="card">
        <h2>Boite d-envoi</h2>
        <p className="card-note">
          Chaque envoi est tracée. Le passage a "Livré" ne vient que d-un webhook signe ou d-un sondage de statut.
        </p>
        {outbox.length === 0 ? (
          <Empty>Aucun message envoyée pour le moment.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Destinataire</th>
                  <th>Canal</th>
                  <th>Modele</th>
                  <th>Statut</th>
                  <th>Date</th>
                  <th className="table-actions-head">Action</th>
                </tr>
              </thead>
              <tbody>
                {outbox.map((m) => (
                  <tr key={m.publicId}>
                    <td className="mono" data-label="Destinataire">{m.to}</td>
                    <td data-label="Canal">{CHANNEL_LABELS[m.channel] ?? m.channel}</td>
                    <td data-label="Modèle">{m.templateName ?? m.templateId ?? '--'}</td>
                    <td data-label="Statut"><Badge status={m.status} label={STATUS_LABELS[m.status] ?? m.status} />
                      {m.errorMessage ? (
                        <div style={{ fontSize: '0.74rem', color: 'var(--c-text-muted)', marginTop: 4 }}>{m.errorMessage}</div>
                      ) : null}
                    </td>
                    <td data-label="Date">{formatDateTime(m.createdAt)}</td>
                    <td className="table-actions" data-label="Action">
                      <Button variant="secondary" onClick={() => void checkStatus(m.publicId)}>
                        Vérifier le statut
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Desabonnements (conformite)</h2>
        <p className="card-note">
          Un destinataire ayant renvoye "STOP" / "ARRET" (ou desabonne manuellement) n-est plus contacte : les
          envois sont refuses et journalises comme "Filtre".
        </p>
        {optouts.length === 0 ? (
          <Empty>Aucun desabonnement enregistrée.</Empty>
        ) : (
          <ul className="plain-list">
            {optouts.map((o) => (
              <li key={`${o.phone}-${o.channel}`}>
                <strong className="mono">{o.phone}</strong>
                <Badge status="neutral" label={o.channel} />
                <small>{o.reason ?? 'sans motif'} -- {formatDateTime(o.createdAt)}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
