// Tableau de bord du responsable des opérations.
// Bannière de bienvenue, quatre accès rapides (loupe), sept indicateurs et deux
// graphiques professionnels avec période de consultation.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  FileText,
  Inbox,
  PlayCircle,
  Users,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../../auth/AuthContext';
import { missionsApi, requestsApi, supportApi, type MissionDetail, type RequestItem } from '../../api/endpoints';
import { formatDate, statusLabel } from '../../common/format';
import { displayName } from '../client-particulier/client-ui';
import { AgentSpinner, AgentStat, StatusPill } from '../agent-centre-appel/agent-ui';

const DONUT_COLORS = ['#f59e0b', '#2563eb', '#10b981', '#ef4444'];

const STARTING = ['order_sent', 'accepted', 'deposit_pending'];
const RUNNING = ['in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation'];
const DONE = ['completed', 'closed'];
const CANCELLED = ['cancelled', 'refused'];

function asList<T>(res: { items: T[] } | T[] | null): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

export function OpsDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [claims, setClaims] = useState(0);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(7);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [reqRes, misRes, ticketRes] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        missionsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null),
        supportApi.tickets({ scope: 'all', pageSize: 100 }).catch(() => null),
      ]);
      if (cancelled) return;
      setRequests(asList(reqRes));
      setMissions(asList(misRes));
      setClaims(asList(ticketRes).filter((t) => t.status === 'open' || t.status === 'in_progress').length);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const cutoff = useMemo(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (days - 1));
    return date;
  }, [days]);

  const inPeriod = <T extends { createdAt?: string }>(rows: T[]): T[] =>
    rows.filter((row) => row.createdAt && new Date(row.createdAt) >= cutoff);

  const stats = useMemo(() => {
    const scopedRequests = inPeriod(requests);
    const scopedMissions = inPeriod(missions);
    return {
      received: scopedRequests.length,
      pending: requests.filter((r) => ['in_review', 'assigned'].includes(r.status)).length,
      assignedProviders: new Set(missions.map((m) => m.providerPublicId).filter(Boolean)).size,
      starting: missions.filter((m) => STARTING.includes(m.status)).length,
      running: missions.filter((m) => RUNNING.includes(m.status)).length,
      done: scopedMissions.filter((m) => DONE.includes(m.status)).length,
      claims,
    };
  }, [requests, missions, claims, cutoff]);

  const donut = useMemo(() => {
    const rows = [
      { name: 'En attente de démarrage', value: missions.filter((m) => STARTING.includes(m.status)).length },
      { name: 'En cours', value: missions.filter((m) => RUNNING.includes(m.status)).length },
      { name: 'Terminées', value: missions.filter((m) => DONE.includes(m.status)).length },
      { name: 'Annulées', value: missions.filter((m) => CANCELLED.includes(m.status)).length },
    ];
    return rows.map((row, index) => ({ ...row, color: DONUT_COLORS[index] })).filter((row) => row.value > 0);
  }, [missions]);

  const curve = useMemo(() => {
    const labels: string[] = [];
    const data: { name: string; demandes: number; missions: number }[] = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
      labels.push(label);
      data.push({
        name: label,
        demandes: requests.filter((r) => (r.createdAt ?? '').slice(0, 10) === key).length,
        missions: missions.filter((m) => (m.createdAt ?? '').slice(0, 10) === key).length,
      });
    }
    const half = Math.floor(data.length / 2) || 1;
    const previous = data.slice(0, half).reduce((sum, row) => sum + row.missions, 0);
    const current = data.slice(-half).reduce((sum, row) => sum + row.missions, 0);
    const trend = previous === 0 ? (current > 0 ? 100 : 0) : Math.round(((current - previous) / previous) * 100);
    return { data, labels, trend, up: trend >= 0 };
  }, [requests, missions, days]);

  const recent = useMemo(
    () => requests.filter((r) => ['in_review', 'assigned', 'mission_created'].includes(r.status)).slice(0, 5),
    [requests],
  );

  const greeting = new Date().getHours() >= 18 ? 'Bonsoir' : 'Bonjour';
  const name = displayName(user);
  const totalMissions = missions.length;

  if (loading) return <AgentSpinner label="Préparation de votre tableau de bord…" />;

  return (
    <>
      <section className="cp-hero ops-hero">
        <div className="cp-hero__body">
          <div className="cp-hero__eyebrow">Espace responsable des opérations</div>
          <h1>{greeting}, {name}</h1>
          <p>
            {stats.pending > 0
              ? `${stats.pending} dossier(s) à examiner et ${stats.starting} mission(s) en attente de démarrage.`
              : 'Vos dossiers sont à jour. Poursuivez la supervision des missions en cours.'}
          </p>
        </div>
      </section>

      <div className="ops-stats">
        <AgentStat icon={<Inbox size={18} />} label="Demandes reçues" value={stats.received} foot={`Sur ${days} jours`} onClick={() => navigate('/espace-operations/dossiers')} />
        <AgentStat icon={<FileText size={18} />} label="Dossiers en attente" value={stats.pending} foot="À examiner ou affectés" tone="warn" onClick={() => navigate('/espace-operations/dossiers')} />
        <AgentStat icon={<Users size={18} />} label="Prestataires affectés" value={stats.assignedProviders} foot="Comptes ayant une mission" onClick={() => navigate('/espace-operations/prestataires')} />
        <AgentStat icon={<PlayCircle size={18} />} label="Missions démarrées" value={stats.running} foot="Interventions en cours" tone="ok" onClick={() => navigate('/espace-operations/suivi-missions')} />
        <AgentStat icon={<CheckCircle2 size={18} />} label="Missions terminées" value={stats.done} foot={`Sur ${days} jours`} tone="ok" onClick={() => navigate('/espace-operations/suivi-missions')} />
        <AgentStat icon={<AlertTriangle size={18} />} label="Réclamations en attente" value={stats.claims} foot="Ouvertes ou en cours" tone="danger" onClick={() => navigate('/espace-operations/reclamations')} />
      </div>

      <div className="ops-chart-row">
        <section className="cp-card ops-chart-card">
          <div className="cp-card__head">
            <div>
              <h2>Répartition des missions</h2>
              <p>Portefeuille global, tous statuts confondus.</p>
            </div>
            <span className="cp-hint">{totalMissions} mission(s)</span>
          </div>
          <div className="ops-chart-card__body">
            <div className="ops-donut">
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
              <div className="ops-donut__center">
                <strong>{totalMissions}</strong>
                <span>missions</span>
              </div>
            </div>
            <div className="ops-legend">
              {donut.length === 0 ? (
                <div className="cp-hint">Aucune mission enregistrée.</div>
              ) : donut.map((item) => (
                <div key={item.name} className="ops-legend__row">
                  <span className="ops-legend__dot" style={{ background: item.color }} />
                  <span>{item.name}</span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="cp-card ops-chart-card">
          <div className="cp-card__head">
            <div>
              <h2>Évolution des missions et demandes</h2>
              <p>Activité enregistrée sur la période sélectionnée.</p>
            </div>
            <div className="ops-chart-actions">
              <span className={`ops-trend${curve.up ? ' is-up' : ' is-down'}`}>
                {curve.up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                {curve.trend > 0 ? '+' : ''}{curve.trend} %
              </span>
              <select className="cp-select ops-period" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Période de consultation">
                <option value={7}>7 jours</option>
                <option value={30}>30 jours</option>
                <option value={90}>90 jours</option>
              </select>
            </div>
          </div>
          <div className="ops-chart-card__body ops-chart-card__body--curve">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={curve.data} margin={{ top: 12, right: 8, bottom: 0, left: -18 }}>
                <defs>
                  <linearGradient id="ops-missions" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="ops-requests" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.18)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={days > 30 ? Math.ceil(days / 8) : days > 7 ? 4 : 0} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={34} />
                <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                <Area type="monotone" dataKey="missions" name="Missions" stroke="#2563eb" strokeWidth={2.2} fill="url(#ops-missions)" isAnimationActive={false} />
                <Area type="monotone" dataKey="demandes" name="Demandes" stroke="#10b981" strokeWidth={2} fill="url(#ops-requests)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
            <div className="ops-chart-legend">
              <span><i style={{ background: '#2563eb' }} /> Missions</span>
              <span><i style={{ background: '#10b981' }} /> Demandes</span>
            </div>
          </div>
        </section>
      </div>

      <section className="cp-card ops-recent">
        <div className="cp-card__head">
          <div>
            <h2>Dossiers à examiner</h2>
            <p>Demandes reçues ou affectées en attente de décision.</p>
          </div>
          <button type="button" className="cp-link" onClick={() => navigate('/espace-operations/dossiers')}>
            Tous les dossiers <ArrowRight size={13} />
          </button>
        </div>
        <div className="cp-card__body">
          {recent.length === 0 ? (
            <div className="cp-empty"><Inbox size={28} />Aucun dossier en attente de validation.</div>
          ) : (
            <div className="ops-recent__list">
              {recent.map((request) => (
                <button
                  key={request.publicId}
                  type="button"
                  className="ops-recent__row"
                  onClick={() => navigate(`/espace-operations/dossiers?dossier=${request.publicId}`)}
                >
                  <span className="ops-recent__icon"><FileText size={15} /></span>
                  <span className="ops-recent__body">
                    <strong>{request.title}</strong>
                    <small>{request.reference} · {formatDate(request.createdAt)} · {request.clientFirstName || request.clientLastName || 'Client'} · {request.categoryName || 'Secteur non précisé'}</small>
                  </span>
                  <StatusPill status={request.status} label={statusLabel('request', request.status)} />
                  <ArrowRight size={14} className="ops-recent__arrow" />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {stats.claims > 0 ? (
        <section className="cp-card ops-alert-card">
          <div className="cp-card__head">
            <div>
              <h2><AlertTriangle size={16} /> Réclamations ouvertes</h2>
              <p>{stats.claims} réclamation(s) attendent une prise en charge.</p>
            </div>
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate('/espace-operations/reclamations')}>
              <ClipboardList size={14} /> Ouvrir le suivi
            </button>
          </div>
        </section>
      ) : null}

    </>
  );
}
