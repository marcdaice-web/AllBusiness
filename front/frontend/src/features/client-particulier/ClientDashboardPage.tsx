// Tableau de bord du Client particulier — première page après connexion.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  FileText,
  MessageSquare,
  PlusCircle,
  ReceiptText,
  Search,
  ShieldCheck,
  ShoppingBag,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import {
  kycApi,
  missionsApi,
  paymentsApi,
  receiptsApi,
  requestsApi,
  supportApi,
  type MissionDetail,
  type MyKycCase,
  type PaymentItem,
  type ReceiptItem,
  type RequestItem,
  type SupportTicket,
} from '../../api/endpoints';
import {
  CAlert,
  CEmpty,
  CPanel,
  CSpinner,
  CStat,
  StatusBadge,
  displayName,
  formatDate,
  formatFcfa,
  labelFor,
} from './client-ui';

const MISSION_ACTIVE = ['order_sent', 'accepted', 'deposit_pending', 'in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation'];
const MISSION_DONE = ['completed', 'closed'];
const PAYMENT_CONFIRMED = ['confirmed', 'reconciled'];

export function ClientDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [kyc, setKyc] = useState<MyKycCase | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [req, mis, pay, rec, kycRes, ticketRes] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        missionsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        paymentsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        receiptsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        kycApi.me().catch(() => []),
        supportApi.tickets({ pageSize: 100 }).catch(() => null),
      ]);
      if (cancelled) return;
      setRequests(req ? (Array.isArray(req) ? req : req.items ?? []) : []);
      setMissions(mis ? (Array.isArray(mis) ? mis : mis.items ?? []) : []);
      setPayments(pay ? (Array.isArray(pay) ? pay : pay.items ?? []) : []);
      setReceipts(rec ? (Array.isArray(rec) ? rec : rec.items ?? []) : []);
      const cases = Array.isArray(kycRes) ? kycRes : [];
      setKyc(cases[0] ?? null);
      setTickets(ticketRes ? (Array.isArray(ticketRes) ? ticketRes : ticketRes.items ?? []) : []);
      setError('');
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const hour = new Date().getHours();
  const greeting = hour < 18 ? 'Bonjour' : 'Bonsoir';
  // Prénom et nom exactement issus du profil du client connecté.
  const fullName =
    `${user?.firstName?.trim() ?? ''} ${user?.lastName?.trim() ?? ''}`.trim() || displayName(user);

  const stats = useMemo(() => {
    const submitted = requests.length;
    const waiting = requests.filter((r) => r.status === 'submitted').length;
    const processing = requests.filter((r) => ['in_review', 'assigned', 'mission_created'].includes(r.status)).length;
    const received = missions.length;
    const toConfirm = missions.filter((m) => ['awaiting_client_confirmation', 'evidence_submitted'].includes(m.status)).length;
    const running = missions.filter((m) => MISSION_ACTIVE.includes(m.status)).length;
    const done = missions.filter((m) => MISSION_DONE.includes(m.status)).length;
    const paid = payments.filter((p) => PAYMENT_CONFIRMED.includes(p.status)).reduce((s, p) => s + Number(p.amount || 0), 0);
    const paidByMission = new Map<string, number>();
    for (const p of payments.filter((x) => PAYMENT_CONFIRMED.includes(x.status) && x.missionPublicId)) {
      paidByMission.set(p.missionPublicId!, (paidByMission.get(p.missionPublicId!) ?? 0) + Number(p.amount || 0));
    }
    const due = missions
      .filter((m) => !['closed', 'cancelled', 'refused'].includes(m.status))
      .reduce((sum, m) => sum + Math.max(0, Number(m.amount || 0) - (paidByMission.get(m.publicId) ?? 0)), 0);
    const openClaims = tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length;
    return { submitted, waiting, processing, received, toConfirm, running, done, paid, due, openClaims };
  }, [requests, missions, payments, tickets]);

  const recent = requests.slice(0, 5);

  const recentActivity = useMemo(() => {
    const items = [
      ...requests.slice(0, 6).map((r) => ({
        kind: 'Demande',
        title: r.title,
        ref: r.reference || r.publicId,
        date: r.createdAt,
        status: r.status,
        to: `/espace-client/demandes/${r.publicId}`,
      })),
      ...missions.slice(0, 6).map((m) => ({
        kind: 'Mission',
        title: m.title || 'Prestation',
        ref: m.publicId,
        date: m.createdAt,
        status: m.status,
        to: `/espace-client/missions/${m.publicId}`,
      })),
    ];
    return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 7);
  }, [requests, missions]);
  const kycTone = kyc?.status === 'approved' ? 'success' : kyc?.status === 'rejected' ? 'danger' : kyc?.status ? 'warning' : 'neutral';

  if (loading) return <CSpinner label="Préparation de votre tableau de bord…" />;

  return (
    <>
      <section className="cp-hero">
        <div className="cp-hero__body">
          <div className="cp-hero__eyebrow">Espace client particulier</div>
          <h1>{greeting}, {fullName}</h1>
          <p>
            {stats.running > 0
              ? `${stats.running} mission${stats.running > 1 ? 's' : ''} en cours · ${stats.processing} demande${stats.processing > 1 ? 's' : ''} en traitement.`
              : 'Décrivez votre besoin : un agent qualifie votre demande et suit la mission de bout en bout.'}
          </p>
          <div className="cp-hero__chips">
            <span className="cp-hero__chip"><ShieldCheck size={13} /> Dossiers strictement privés</span>
            <span className="cp-hero__chip"><ReceiptText size={13} /> Reçus vérifiables</span>
          </div>
        </div>
        <div className="cp-hero__actions">
          <button type="button" className="cp-btn cp-btn--primary" onClick={() => navigate('/espace-client/demandes?nouvelle=1')}>
            <PlusCircle size={16} /> Nouvelle demande
          </button>
          <button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-client/prestataires')}>
            <Search size={16} /> Trouver un prestataire
          </button>
        </div>
      </section>

      {error ? <CAlert kind="error">{error}</CAlert> : null}

      <div className="cp-stats" style={{ marginBottom: 20 }}>
        <CStat icon={FileText} label="Demandes soumises" value={stats.submitted} foot="Tous vos dossiers" tag="Total" onClick={() => navigate('/espace-client/demandes')} />
        <CStat icon={ClipboardList} label="Demandes en traitement" value={stats.processing} foot="Prises en charge par un agent" tone="info" onClick={() => navigate('/espace-client/demandes?statut=in_review')} />
        <CStat icon={AlertTriangle} label="Missions à confirmer" value={stats.toConfirm} foot="Action attendue de votre part" tone="danger" tag={stats.toConfirm > 0 ? 'À faire' : undefined} onClick={() => navigate('/espace-client/missions?statut=awaiting_client_confirmation')} />
        <CStat icon={CalendarCheck} label="Missions en cours" value={stats.running} foot="Interventions actives" tone="ok" onClick={() => navigate('/espace-client/missions')} />
        <CStat icon={Wallet} label="Situation des paiements" value={<span>{formatFcfa(stats.paid)} <small>réglés</small></span>} foot={`Reste à régler : ${formatFcfa(stats.due)}`} tone="accent" onClick={() => navigate('/espace-client/paiements')} />
      </div>

      <div className="cp-grid cp-grid--dash">
        <div className="cp-stack">
          <CPanel
            title="Mes demandes récentes"
            subtitle="Chaque dossier est suivi par un agent responsable."
            action={<button type="button" className="cp-link" onClick={() => navigate('/espace-client/demandes')}>Tout voir <ArrowRight size={13} /></button>}
          >
            {recent.length === 0 ? (
              <CEmpty icon={FileText}>Aucune demande pour le moment. Commencez par décrire votre besoin.</CEmpty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {recent.map((r) => (
                  <button
                    key={r.publicId}
                    type="button"
                    onClick={() => navigate(`/espace-client/demandes/${r.publicId}`)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', cursor: 'pointer',
                      padding: '11px 12px', borderRadius: 12, border: '1px solid var(--cp-line)',
                      background: 'var(--cp-surface)', color: 'var(--cp-ink)',
                    }}
                  >
                    <span className="cp-quick__icon" style={{ width: 34, height: 34 }}><FileText size={15} /></span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 13.2, fontWeight: 650, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</span>
                      <span style={{ display: 'block', fontSize: 11.4, color: 'var(--cp-muted)' }}>{r.reference || r.publicId} · {formatDate(r.createdAt)}</span>
                    </span>
                    <StatusBadge status={r.status} label={labelFor('request', r.status)} />
                  </button>
                ))}
              </div>
            )}
          </CPanel>

          <CPanel title="Accès rapides" subtitle="Les gestes utiles en un clic.">
            <div className="cp-quick">
              {[
                { label: 'Nouvelle demande', hint: 'Décrire un besoin', icon: PlusCircle, to: '/espace-client/demandes?nouvelle=1' },
                { label: 'Trouver un prestataire', hint: 'Parcourir les professionnels', icon: Search, to: '/espace-client/prestataires' },
                { label: 'Produits et services', hint: 'Annonces des vendeurs', icon: ShoppingBag, to: '/espace-client/produits' },
                { label: 'Messages', hint: 'Échanger avec mon agent', icon: MessageSquare, to: '/espace-client/messages' },
              ].map((q) => {
                const Icon = q.icon;
                return (
                  <button key={q.label} type="button" className="cp-quick__item" onClick={() => navigate(q.to)}>
                    <span className="cp-quick__icon"><Icon size={16} /></span>
                    <span><strong>{q.label}</strong><small>{q.hint}</small></span>
                    <ArrowRight size={14} style={{ marginLeft: 'auto', color: 'var(--cp-muted)' }} />
                  </button>
                );
              })}
            </div>
          </CPanel>
        </div>

        <div className="cp-stack">
          <CPanel title="Mon identification" subtitle="Statut de votre dossier KYC.">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <span className="cp-quick__icon" style={{ width: 44, height: 44 }}><ShieldCheck size={20} /></span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{kyc ? labelFor('kyc', kyc.status) : 'Dossier non soumis'}</div>
                <div style={{ fontSize: 11.8, color: 'var(--cp-muted)' }}>
                  {kyc ? `Mise à jour le ${formatDate(kyc.updatedAt)}` : 'Complétez votre identification pour sécuriser vos dossiers.'}
                </div>
              </div>
            </div>
            <span className={`cp-badge cp-badge--${kycTone}`}>{kyc ? labelFor('kyc', kyc.status) : 'À soumettre'}</span>
            {kyc?.decisionReason ? <p className="cp-hint" style={{ marginTop: 10 }}>{kyc.decisionReason}</p> : null}
            <div style={{ marginTop: 14 }}>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate('/espace-client/kyc')}>
                {kyc ? 'Consulter mon dossier' : 'Commencer mon identification'}
              </button>
            </div>
          </CPanel>

          <CPanel title="Réclamations" subtitle="Suivi de vos demandes d'assistance.">
            <div className="cp-between">
              <div>
                <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1 }}>{stats.openClaims}</div>
                <div className="cp-hint">réclamation(s) en cours</div>
              </div>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate('/espace-client/reclamations')}>
                Ouvrir le suivi
              </button>
            </div>
          </CPanel>

          <CPanel title="Reçus disponibles" subtitle="Justificatifs téléchargeables au format PDF.">
            <div className="cp-between">
              <div>
                <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1 }}>{receipts.length}</div>
                <div className="cp-hint">reçu(s) émis</div>
              </div>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate('/espace-client/paiements')}>
                Voir les reçus
              </button>
            </div>
          </CPanel>
        </div>
      </div>

      <CPanel title="Activité récente" subtitle="Vos dernières demandes et missions, du plus récent au plus ancien." action={<button type="button" className="cp-link" onClick={() => navigate('/espace-client/historique')}>Tout l'historique <ArrowRight size={13} /></button>}>
        {recentActivity.length === 0 ? (
          <CEmpty icon={FileText}>Aucune activité pour le moment. Commencez par décrire votre besoin.</CEmpty>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {recentActivity.map((a) => (
              <button
                key={`${a.kind}-${a.ref}`}
                type="button"
                onClick={() => navigate(a.to)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', cursor: 'pointer',
                  padding: '10px 12px', borderRadius: 12, border: '1px solid var(--cp-line)',
                  background: 'var(--cp-surface)', color: 'var(--cp-ink)',
                }}
              >
                <span className="cp-quick__icon" style={{ width: 32, height: 32 }}>
                  {a.kind === 'Demande' ? <FileText size={14} /> : <ClipboardList size={14} />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 650, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.title}</span>
                  <span style={{ display: 'block', fontSize: 11.2, color: 'var(--cp-muted)' }}>{a.kind} · {a.ref} · {formatDate(a.date)}</span>
                </span>
                <StatusBadge status={a.status} label={labelFor(a.kind === 'Demande' ? 'request' : 'mission', a.status)} />
              </button>
            ))}
          </div>
        )}
      </CPanel>
    </>
  );
}
