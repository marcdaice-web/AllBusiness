// Tableau de bord de l'agent du centre d'appel.
// Bannière de bienvenue bleue (comme l'espace client particulier), cinq
// indicateurs interactifs et suivi visuel des demandes.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ClipboardList,
  FileSearch,
  FileText,
  Inbox,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Area, AreaChart, Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { useAuth } from '../../auth/AuthContext';
import {
  kycApi,
  requestsApi,
  usersApi,
  type AdminUser,
  type RequestItem,
} from '../../api/endpoints';
import { formatDate, statusLabel } from '../../common/format';
import { displayName } from '../client-particulier/client-ui';
import { AgentPageHead, AgentSpinner, AgentStat, StatusPill } from './agent-ui';

function isCompany(u: AdminUser): boolean {
  return u.accountType === 'company' || (u.roles ?? []).includes('client_company');
}

const DONUT_COLORS = ['#2563eb', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

export function AgentDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [clients, setClients] = useState<AdminUser[]>([]);
  const [kycCount, setKycCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [requestRes, clientRes, kycRes] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        usersApi.callCenterClients().catch(() => null),
        kycApi.queue({ page: 1, pageSize: 100 }).catch(() => null),
      ]);
      if (cancelled) return;
      setRequests(requestRes ? (Array.isArray(requestRes) ? requestRes : requestRes.items ?? []) : []);
      setClients(clientRes?.items ?? []);
      const kycList = kycRes ? (Array.isArray(kycRes) ? kycRes : kycRes.items ?? []) : [];
      setKycCount(
        kycList.filter((c) => ['pending', 'in_review', 'awaiting_documents'].includes(c.status)).length,
      );
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const stats = useMemo(() => {
    const received = requests.length;
    const toQualify = requests.filter((r) => r.status === 'submitted' || r.status === 'in_review').length;
    const pendingDossiers = requests.filter((r) => r.status === 'assigned' || r.status === 'mission_created').length;
    return {
      clients: clients.length,
      companies: clients.filter(isCompany).length,
      received,
      toQualify,
      pendingDossiers,
      kycCount,
      closed: requests.filter((r) => r.status === 'closed').length,
      cancelled: requests.filter((r) => r.status === 'cancelled').length,
    };
  }, [requests, clients, kycCount]);

  const donut = useMemo(() => {
    const rows = [
      { name: 'À qualifier', value: requests.filter((r) => r.status === 'submitted' || r.status === 'in_review').length },
      { name: 'Affectées', value: requests.filter((r) => r.status === 'assigned').length },
      { name: 'Missions créées', value: requests.filter((r) => r.status === 'mission_created').length },
      { name: 'Clôturées', value: requests.filter((r) => r.status === 'closed').length },
      { name: 'Annulées', value: requests.filter((r) => r.status === 'cancelled').length },
    ];
    return rows
      .map((row, index) => ({ ...row, color: DONUT_COLORS[index] }))
      .filter((row) => row.value > 0);
  }, [requests]);

  const curve = useMemo(() => {
    const days = 7;
    const labels: string[] = [];
    const values: number[] = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      labels.push(d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }));
      values.push(requests.filter((r) => (r.createdAt ?? '').slice(0, 10) === key).length);
    }
    const previous = values.slice(0, 3).reduce((sum, v) => sum + v, 0);
    const current = values.slice(-3).reduce((sum, v) => sum + v, 0);
    const trend = previous === 0 ? (current > 0 ? 100 : 0) : Math.round(((current - previous) / previous) * 100);
    return {
      data: labels.map((label, index) => ({ name: label, demandes: values[index] })),
      trend,
      up: trend >= 0,
    };
  }, [requests]);

  const recent = requests.slice(0, 5);
  const greeting = new Date().getHours() >= 18 ? 'Bonsoir' : 'Bonjour';
  // Prénom et nom complets, sans point final après la salutation.
  const name = displayName(user);

  if (loading) return <AgentSpinner label="Préparation de votre tableau de bord…" />;

  return (
    <>
      <section className="cp-hero">
        <div className="cp-hero__body">
          <div className="cp-hero__eyebrow">Espace agent</div>
          <h1>{greeting}, {name}</h1>
          <p>
            {stats.toQualify > 0
              ? `${stats.toQualify} demande(s) à qualifier et ${stats.pendingDossiers} dossier(s) en attente de traitement.`
              : 'Toutes les demandes reçues sont à jour. Poursuivez le suivi des dossiers.'}
          </p>
        </div>
      </section>

      <div className="cp-stats agent-stats" style={{ marginBottom: 20 }}>
        <AgentStat
          icon={<Users size={18} />}
          label="Clients"
          value={stats.clients}
          foot={`${stats.companies} entreprise(s)`}
          onClick={() => navigate('/espace-agent/clients')}
        />
        <AgentStat
          icon={<Inbox size={18} />}
          label="Demandes reçues"
          value={stats.received}
          foot="Toutes périodes"
          onClick={() => navigate('/espace-agent/demandes')}
        />
        <AgentStat
          icon={<FileSearch size={18} />}
          label="Demandes à qualifier"
          value={stats.toQualify}
          foot="Soumises ou en examen"
          tone="warn"
          tag="À traiter"
          onClick={() => navigate('/espace-agent/qualification')}
        />
        <AgentStat
          icon={<ClipboardList size={18} />}
          label="Dossiers en attente"
          value={stats.pendingDossiers}
          foot="Affectés ou mission créée"
          onClick={() => navigate('/espace-agent/dossiers-clients')}
        />
        <AgentStat
          icon={<ShieldCheck size={18} />}
          label="KYC à vérifier"
          value={stats.kycCount}
          foot="Prestataires et comptes"
          tone="warn"
          onClick={() => navigate('/espace-agent/kyc')}
        />
      </div>

      <div className="agent-charts">
        <section className="cp-card agent-chart-card">
          <div className="cp-card__head">
            <div>
              <h2>Répartition des demandes</h2>
              <p>Vue d’ensemble du portefeuille de l’agent.</p>
            </div>
            <span className="cp-hint">{stats.received} demande(s)</span>
          </div>
          <div className="agent-chart-card__body">
            <div className="agent-donut">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donut.length ? donut : [{ name: 'Aucune', value: 1, color: '#e6e9f1' }]}
                    dataKey="value"
                    innerRadius="68%"
                    outerRadius="90%"
                    paddingAngle={donut.length > 1 ? 3 : 0}
                    stroke="none"
                    startAngle={90}
                    endAngle={-270}
                    isAnimationActive={false}
                  >
                    {(donut.length ? donut : [{ color: '#e6e9f1' }]).map((entry, index) => (
                      <Cell key={index} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="agent-donut__center">
                <strong>{stats.received}</strong>
                <span>demandes</span>
              </div>
            </div>
            <div className="agent-legend">
              {donut.length === 0 ? (
                <div className="cp-hint">Aucune demande à répartir pour le moment.</div>
              ) : (
                donut.map((item) => (
                  <div key={item.name} className="agent-legend__row">
                    <span className="agent-legend__dot" style={{ background: item.color }} />
                    <span>{item.name}</span>
                    <strong>{item.value}</strong>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        <section className="cp-card agent-chart-card">
          <div className="cp-card__head">
            <div>
              <h2>Évolution des demandes</h2>
              <p>Demandes reçues sur les 7 derniers jours.</p>
            </div>
            <span className={`agent-trend${curve.up ? ' is-up' : ' is-down'}`}>
              {curve.up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
              {curve.trend > 0 ? '+' : ''}{curve.trend} %
            </span>
          </div>
          <div className="agent-chart-card__body agent-chart-card__body--curve">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={curve.data} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="agent-evol" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.24} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area
                  type="monotone"
                  dataKey="demandes"
                  stroke="#2563eb"
                  strokeWidth={2.2}
                  fill="url(#agent-evol)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
            <div className="agent-chart-labels">
              {curve.data.map((point) => <span key={point.name}>{point.name}</span>)}
            </div>
          </div>
        </section>
      </div>

      <section className="cp-card agent-recent">
        <div className="cp-card__head">
          <div>
            <h2>Dernières demandes reçues</h2>
            <p>Qualifiez et orientez les dossiers dès leur réception.</p>
          </div>
          <button type="button" className="cp-link" onClick={() => navigate('/espace-agent/demandes')}>
            Toutes les demandes <ArrowRight size={13} />
          </button>
        </div>
        <div className="cp-card__body">
          {recent.length === 0 ? (
            <div className="cp-empty"><Inbox size={28} />Aucune demande reçue pour le moment.</div>
          ) : (
            <div className="agent-recent__list">
              {recent.map((request) => (
                <button
                  key={request.publicId}
                  type="button"
                  className="agent-recent__row"
                  onClick={() => navigate(`/espace-agent/demandes/${request.publicId}`)}
                >
                  <span className="agent-recent__icon"><FileText size={15} /></span>
                  <span className="agent-recent__body">
                    <strong>{request.title}</strong>
                    <small>{request.reference} · {formatDate(request.createdAt)} · {request.clientFirstName || request.clientLastName || 'Client'}</small>
                  </span>
                  <StatusPill status={request.status} label={statusLabel('request', request.status)} />
                  <ArrowRight size={14} className="agent-recent__arrow" />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
