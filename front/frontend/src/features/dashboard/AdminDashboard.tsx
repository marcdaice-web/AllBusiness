// Tableau de bord de l'administrateur principal — même organisation que le
// tableau de bord du responsable des opérations : salutation, six indicateurs
// cliquables (icône, valeur réelle, libellé), anneau à gauche et évolution
// réelle des demandes et missions sur une période lisible.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { dashboardApi, type AdminDashboard as AdminDashboardData } from '../../api/endpoints';
import { Alert, Empty, Spinner } from '../../components/ui';
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  ArrowDownRight, ArrowUpRight, Megaphone, ShieldCheck, UserCheck, UserRound, UserX, Users,
} from 'lucide-react';
import './dashboard.css';

const PALETTE = ['#2563eb', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6'];
const PERIODS = [7, 14, 30, 90];

export function AdminDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [days, setDays] = useState(7);
  const [compactDonut, setCompactDonut] = useState(() => (typeof window !== 'undefined' ? window.innerWidth <= 760 : false));

  useEffect(() => {
    const onResize = () => setCompactDonut(window.innerWidth <= 760);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let first = true;
    const refresh = async () => {
      try {
        const res = await dashboardApi.admin({ days });
        if (!cancelled) {
          setData(res);
          setError('');
        }
      } catch {
        if (!cancelled && first) setError('Indicateurs momentanément indisponibles.');
      } finally {
        if (!cancelled && first) setLoading(false);
        first = false;
      }
    };
    void refresh();
    // Mise à jour automatique ; aucun bouton « Actualiser » n'est nécessaire.
    const timer = window.setInterval(() => { void refresh(); }, 60_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [days]);

  const badges = useMemo(() => {
    const totals = data?.totals;
    return [
      // Ouvre directement la sous-rubrique « Utilisateurs inscrits » et son tableau.
      { label: 'Utilisateurs inscrits', value: totals?.users ?? 0, icon: Users, to: '/utilisateur?vue=inscrits', tone: 'blue', foot: 'Tous les comptes de la plateforme' },
      { label: 'Utilisateurs actifs', value: totals?.activeUsers ?? 0, icon: UserCheck, to: '/utilisateur', tone: 'green', foot: 'Comptes autorisés à se connecter' },
      { label: 'Utilisateurs internes', value: totals?.internalUsers ?? 0, icon: UserRound, to: '/utilisateur', tone: 'cyan', foot: 'Agents et responsables' },
      { label: 'KYC en attente', value: totals?.kycPending ?? 0, icon: ShieldCheck, to: '/kyc-administrateur', tone: 'amber', foot: 'Dossiers à examiner' },
      { label: 'Publications en attente', value: totals?.publicationsPending ?? 0, icon: Megaphone, to: '/publications', tone: 'violet', foot: 'Annonces à valider' },
      { label: 'Comptes suspendus', value: totals?.suspendedAccounts ?? 0, icon: UserX, to: '/sanctions', tone: 'red', foot: 'Sanctions en cours' },
    ];
  }, [data]);

  const distribution = useMemo(() => {
    if (!data) return [] as { name: string; value: number }[];
    return [
      { name: 'Comptes internes', value: data.usersByType.internal ?? 0 },
      { name: 'Clients particuliers', value: data.usersByType.individual ?? 0 },
      { name: 'Clients entreprises', value: data.usersByType.company ?? 0 },
      { name: 'Prestataires', value: data.usersByType.provider ?? 0 },
      { name: 'Vendeurs', value: data.usersByType.vendeur ?? 0 },
    ].filter((d) => d.value > 0);
  }, [data]);

  const donutTotal = distribution.reduce((sum, item) => sum + item.value, 0);

  const evolution = useMemo(() => {
    if (!data) return { data: [] as { name: string; demandes: number; missions: number }[], trend: 0, up: true };
    const labels = data.evolution.requests.labels;
    const rows = labels.map((label, i) => ({
      name: label,
      demandes: data.evolution.requests.values[i] ?? 0,
      missions: data.evolution.missions.values[i] ?? 0,
    }));
    const half = Math.max(1, Math.floor(rows.length / 2));
    const previous = rows.slice(0, half).reduce((sum, row) => sum + row.demandes + row.missions, 0);
    const current = rows.slice(-half).reduce((sum, row) => sum + row.demandes + row.missions, 0);
    const trend = previous === 0 ? (current > 0 ? 100 : 0) : Math.round(((current - previous) / previous) * 100);
    return { data: rows, trend, up: trend >= 0 };
  }, [data]);

  if (loading) return <Spinner label="Chargement du tableau de bord…" />;

  const fullName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();
  const greeting = new Date().getHours() >= 18 ? 'Bonsoir' : 'Bonjour';

  return (
    <div className="admin-dash">
      <section className="admin-dash__hero">
        <div>
          <span className="admin-dash__eyebrow">Administration principale</span>
          <h1>{greeting}, {fullName || 'administrateur'}</h1>
          <p>
            {data?.totals.users ?? 0} compte(s) · {data?.totals.requests ?? 0} demande(s) · {data?.totals.missions ?? 0} mission(s)
          </p>
        </div>
        <span className="admin-dash__hero-badge"><ShieldCheck size={16} /> Accès administrateur principal</span>
      </section>

      {error ? <Alert kind="warning">{error}</Alert> : null}

      <section className="admin-badges" aria-label="Indicateurs clés">
        {badges.map((badge) => {
          const Icon = badge.icon;
          return (
            <button
              key={badge.label}
              type="button"
              className={`admin-badge admin-badge--${badge.tone}`}
              onClick={() => navigate(badge.to)}
            >
              <span className="admin-badge__icon"><Icon size={19} /></span>
              <strong className="admin-badge__value">{badge.value.toLocaleString('fr-FR')}</strong>
              <span className="admin-badge__label">{badge.label}</span>
              <span className="admin-badge__foot">{badge.foot}</span>
            </button>
          );
        })}
      </section>

      <section className="admin-dash__panels">
        <div className="admin-card admin-card--donut">
          <div className="admin-card__head">
            <div>
              <h2 className="admin-card__title">Répartition des utilisateurs</h2>
              <span className="admin-card__hint">Comptes enregistrés, tous profils</span>
            </div>
            <span className="admin-card__hint">{donutTotal.toLocaleString('fr-FR')} compte(s)</span>
          </div>
          {distribution.length === 0 ? (
            <Empty>Aucune donnée.</Empty>
          ) : (
            <div className="admin-donut">
              <div className="admin-donut__chart admin-donut__chart--left">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={distribution}
                      dataKey="value"
                      innerRadius={compactDonut ? 48 : 64}
                      outerRadius={compactDonut ? 72 : 94}
                      paddingAngle={3}
                      stroke="none"
                      startAngle={90}
                      endAngle={-270}
                      isAnimationActive={false}
                    >
                      {distribution.map((entry, i) => (
                        <Cell key={entry.name} fill={PALETTE[i % PALETTE.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => `${value ?? 0}`} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="admin-donut__center" aria-label={`${donutTotal} utilisateurs au total`}>
                  <strong>{donutTotal.toLocaleString('fr-FR')}</strong>
                  <span>utilisateurs</span>
                </div>
              </div>
              <ul className="admin-legend">
                {distribution.map((entry, i) => (
                  <li key={entry.name}>
                    <span className="admin-legend__dot" style={{ background: PALETTE[i % PALETTE.length] }} />
                    <span>{entry.name}</span>
                    <b>{entry.value.toLocaleString('fr-FR')}</b>
                    <span className="admin-legend__pct">
                      {donutTotal > 0 ? Math.round((entry.value / donutTotal) * 100) : 0} %
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="admin-card admin-card--curve">
          <div className="admin-card__head">
            <div>
              <h2 className="admin-card__title">Évolution des demandes et des missions</h2>
              <span className="admin-card__hint">
                {days} derniers jours · données réelles, pics et ralentissements visibles
              </span>
            </div>
            <div className="admin-chart-actions">
              <span className={`admin-trend${evolution.up ? ' is-up' : ' is-down'}`}>
                {evolution.up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                {evolution.trend > 0 ? '+' : ''}{evolution.trend} %
              </span>
              <select
                className="admin-period"
                value={days}
                onChange={(e) => { setDays(Number(e.target.value)); setLoading(true); }}
                aria-label="Période de consultation"
              >
                {PERIODS.map((value) => (
                  <option key={value} value={value}>{value} jours</option>
                ))}
              </select>
            </div>
          </div>
          {evolution.data.length === 0 ? (
            <Empty>Aucune donnée.</Empty>
          ) : (
            <>
              <div className="admin-curve">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={evolution.data} margin={{ top: 12, right: 14, bottom: 0, left: -14 }}>
                    <defs>
                      <linearGradient id="admin-req" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#2563eb" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="admin-mis" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity={0.24} />
                        <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--c-border-soft)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10 }}
                      stroke="var(--c-text-muted)"
                      tickLine={false}
                      axisLine={false}
                      interval={days > 30 ? Math.ceil(days / 8) : days > 14 ? 2 : 0}
                      minTickGap={26}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10 }}
                      stroke="var(--c-text-muted)"
                      tickLine={false}
                      axisLine={false}
                      width={34}
                    />
                    <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="demandes"
                      name="Demandes"
                      stroke="#2563eb"
                      strokeWidth={2.4}
                      fill="url(#admin-req)"
                      dot={{ r: 2, strokeWidth: 1 }}
                      activeDot={{ r: 4 }}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="missions"
                      name="Missions"
                      stroke="#10b981"
                      strokeWidth={2.2}
                      fill="url(#admin-mis)"
                      dot={{ r: 2, strokeWidth: 1 }}
                      activeDot={{ r: 4 }}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="admin-chart-legend">
                <span><i style={{ background: '#2563eb' }} /> Demandes</span>
                <span><i style={{ background: '#10b981' }} /> Missions</span>
              </div>
            </>
          )}
        </div>
      </section>

    </div>
  );
}