// Assistance & Escalade — fonctionnalités secondaires de l'agent du centre d'appel.
// Escalade : dossiers signalés à la supervision (tickets ouverts/urgents).
// Assistance : raccourcis et consignes de traitement, sans modifier les dossiers.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  LifeBuoy,
  MessageSquare,
  PhoneCall,
  ShieldCheck,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { supportApi, type SupportTicket } from '../../api/endpoints';
import { formatDateTime, statusLabel } from '../../common/format';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { AgentEmpty, AgentPageHead, AgentSpinner, AgentStat, StatusPill } from './agent-ui';
import { CPanel } from '../client-particulier/client-ui';

const ESCALATION_KEYWORDS = ['escalade', 'urgent', 'litige', 'retard', 'incident', 'plainte'];

function isEscalation(ticket: SupportTicket): boolean {
  if (ticket.status === 'open') return true;
  const hay = `${ticket.subject ?? ''} ${ticket.description ?? ''}`.toLowerCase();
  return ESCALATION_KEYWORDS.some((word) => hay.includes(word));
}

export function EscaladePage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice, 3000);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await supportApi.tickets({ pageSize: 100 });
      setTickets(Array.isArray(res) ? res : res.items ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les escalades sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const escalated = useMemo(() => tickets.filter(isEscalation), [tickets]);

  const markInProgress = async (publicId: string) => {
    setError('');
    setNotice('');
    try {
      await supportApi.updateTicket(publicId, { status: 'in_progress' });
      setNotice('Le dossier a été pris en charge par la supervision.');
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action impossible sur ce dossier.');
    }
  };

  return (
    <>
      <AgentPageHead
        title="Escalade"
        subtitle="Dossiers sensibles ou bloqués transmis à la supervision pour arbitrage."
      />

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <AgentStat icon={<AlertTriangle size={18} />} label="À escalader" value={escalated.length} foot="Dossiers signalés" tone="danger" />
        <AgentStat icon={<ShieldCheck size={18} />} label="En cours" value={tickets.filter((t) => t.status === 'in_progress').length} foot="Pris en charge" />
        <AgentStat icon={<MessageSquare size={18} />} label="Tickets suivis" value={tickets.length} foot="Réclamations accessibles" />
      </div>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}
      {loading ? <AgentSpinner label="Chargement des escalades…" /> : null}
      {!loading && escalated.length === 0 ? (
        <AgentEmpty title="Aucune escalade en attente" hint="Les dossiers signalés par les clients ou les agents apparaîtront ici." />
      ) : null}

      {!loading && escalated.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Objet</th>
                <th>Ouverte le</th>
                <th>Statut</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {escalated.map((t) => (
                <tr key={t.publicId}>
                  <td className="is-ref">{t.reference ?? t.publicId}</td>
                  <td className="is-strong">{t.subject}</td>
                  <td className="is-muted">{formatDateTime(t.createdAt)}</td>
                  <td><StatusPill status={t.status} label={statusLabel('other', t.status)} /></td>
                  <td style={{ textAlign: 'right' }}>
                    <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void markInProgress(t.publicId ?? '')}>
                      Prendre en charge
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

const GUIDES = [
  {
    title: 'Qualifier une demande',
    text: 'Vérifiez l’identité, le secteur, le lieu et le budget. Complétez les informations manquantes avant de transmettre au responsable des opérations.',
  },
  {
    title: 'Signer et transmettre',
    text: 'La signature électronique de l’agent engage la conformité du dossier. Le responsable des opérations reçoit une notification automatique.',
  },
  {
    title: 'Messagerie du dossier',
    text: 'Toutes les pièces et échanges restent rattachés au dossier. Ne communiquez jamais de données bancaires dans la conversation.',
  },
  {
    title: 'Escalade',
    text: 'Un dossier bloqué, sensible ou contesté est escaladé à la supervision avec un motif clair. Aucune décision financière n’est prise par l’agent.',
  },
];

export function AssistancePage() {
  return (
    <>
      <AgentPageHead
        title="Assistance"
        subtitle="Consignes de traitement et accès directs aux outils du dossier."
      />

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <AgentStat icon={<LifeBuoy size={18} />} label="Guides" value={GUIDES.length} foot="Procédures internes" />
        <AgentStat icon={<PhoneCall size={18} />} label="Support interne" value="24/7" foot="Supervision joignable" />
      </div>

      <div className="cp-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', marginBottom: 18 }}>
        {GUIDES.map((guide) => (
          <CPanel key={guide.title} title={guide.title}>
            <p className="cp-hint" style={{ margin: 0 }}>{guide.text}</p>
          </CPanel>
        ))}
      </div>

      <CPanel title="Accès directs">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <Link className="cp-btn cp-btn--secondary cp-btn--sm" to="/espace-agent/demandes">Demandes à qualifier</Link>
          <Link className="cp-btn cp-btn--secondary cp-btn--sm" to="/espace-agent/messages">Messagerie des dossiers</Link>
          <Link className="cp-btn cp-btn--secondary cp-btn--sm" to="/espace-agent/reclamations">Réclamations</Link>
          <Link className="cp-btn cp-btn--secondary cp-btn--sm" to="/espace-agent/escalade">Escalade</Link>
          <Link className="cp-btn cp-btn--secondary cp-btn--sm" to="/espace-agent/kyc">Vérification KYC</Link>
        </div>
      </CPanel>
    </>
  );
}
