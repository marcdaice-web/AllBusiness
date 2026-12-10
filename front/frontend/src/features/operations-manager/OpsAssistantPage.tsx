// Assistant intelligent — responsable des opérations.
// L'IA analyse une demande validée et propose TROIS prestataires classés par
// compatibilité. Elle recommande et explique : la décision d'attribution reste
// humaine. « Retenir » ouvre l'attribution avec le prestataire présélectionné.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { useNavigate } from 'react-router-dom';
import { Bot, Check, Columns3, FileText, Play, RotateCcw, Search, Sparkles, UserCheck, X } from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  assistantApi,
  missionsApi,
  providersApi,
  requestsApi,
  type AssistantAnalysis,
  type MissionDetail,
  type ProviderProfile,
  type RequestItem,
} from '../../api/endpoints';
import { formatDate, statusLabel } from '../../common/format';
import { AgentEmpty, AgentPageHead, AgentSpinner, StatusPill } from '../agent-centre-appel/agent-ui';

type ProviderInsight = {
  publicId: string;
  name: string;
  matchScore: number;
  yearsExperience: number | null;
  areas: string[];
  reasons: string[];
  location: string;
  availability: string;
  activeMissions: number;
  doneMissions: number;
  profile: ProviderProfile | null;
};

const ACTIVE = ['order_sent', 'accepted', 'deposit_pending', 'in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation'];
const DONE = ['completed', 'closed'];

function asList<T>(res: { items: T[] } | T[] | null): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

function clientName(r: RequestItem): string {
  return `${r.clientFirstName ?? ''} ${r.clientLastName ?? ''}`.trim() || 'Client';
}

export function OpsAssistantPage() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useAutoDismiss(error, setError);
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice);
  /** Message éphémère (2 s) affiché entre le texte descriptif et les filtres. */
  const [flash, setFlash] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [sectorFilter, setSectorFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AssistantAnalysis | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [insights, setInsights] = useState<ProviderInsight[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [compared, setCompared] = useState<string[]>([]);
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [decisionMode, setDecisionMode] = useState<'accept' | 'reject' | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);

  const openProfile = async (publicId: string) => {
    setProfileLoading(true);
    try {
      setProfile(await providersApi.profile(publicId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Profil indisponible.');
    } finally {
      setProfileLoading(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reqRes, misRes] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        missionsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null),
      ]);
      const list = asList(reqRes);
      setRequests(list);
      setMissions(asList(misRes));
      setSelected((current) => current ?? list.find((r) => r.status === 'mission_created')?.publicId ?? null);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les demandes sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Le rappel « aucun prestataire compatible » ne reste affiché que 2 secondes.
  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(''), 2000);
    return () => window.clearTimeout(timer);
  }, [flash]);

  // Seules les demandes validées par les opérations peuvent être analysées
  // pour choisir un prestataire : aucune analyse sur un dossier déjà affecté.
  const validated = useMemo(
    () => requests.filter((r) => r.status === 'mission_created'),
    [requests],
  );

  const sectors = useMemo(
    () => Array.from(new Set(validated.map((r) => r.categoryName).filter(Boolean))) as string[],
    [validated],
  );
  const areas = useMemo(
    () => Array.from(new Set(validated.map((r) => r.location).filter(Boolean))) as string[],
    [validated],
  );
  const [searchPending, setSearchPending] = useState(false);

  const clearSearch = () => {
    setSearchInput('');
    setSectorFilter('');
    setAreaFilter('');
  };

  const visible = useMemo(() => {
    const term = searchInput.trim().toLowerCase();
    return validated.filter((r) => {
      if (sectorFilter && r.categoryName !== sectorFilter) return false;
      if (areaFilter && r.location !== areaFilter) return false;
      if (term && !['reference', 'title', 'clientName', 'categoryName', 'location'].filter(Boolean).some((v) =>
        r[v as keyof RequestItem]?.toString().toLowerCase().includes(term),
      )) return false;
      return true;
    });
  }, [validated, searchInput, sectorFilter, areaFilter]);

  const missionsByProvider = useMemo(() => {
    const map = new Map<string, MissionDetail[]>();
    for (const mission of missions) {
      if (!mission.providerPublicId) continue;
      map.set(mission.providerPublicId, [...(map.get(mission.providerPublicId) ?? []), mission]);
    }
    return map;
  }, [missions]);

  const analyze = useCallback(async (requestPublicId: string) => {
    setAnalyzing(true);
    setError('');
    setNotice('');
    setCompared([]);
    try {
      const result = await assistantApi.analyze(requestPublicId);
      setAnalysis(result);
      setSummaryOpen(true);
      const top = (result.providers ?? []).slice(0, 3);
      const enriched = await Promise.all(top.map(async (provider) => {
        const profile = await providersApi.profile(provider.publicId).catch(() => null);
        const mine = missionsByProvider.get(provider.publicId) ?? [];
        const active = mine.filter((m) => ACTIVE.includes(m.status)).length;
        const done = mine.filter((m) => DONE.includes(m.status)).length;
        return {
          publicId: provider.publicId,
          name: provider.name,
          matchScore: provider.matchScore,
          yearsExperience: provider.yearsExperience,
          areas: provider.areas ?? [],
          reasons: provider.reasons ?? [],
          location: profile?.serviceAreas?.[0] ?? 'Zone non renseignée',
          availability: active === 0 ? 'Disponible' : `Occupé (${active} mission${active > 1 ? 's' : ''})`,
          activeMissions: active,
          doneMissions: done,
          profile,
        } satisfies ProviderInsight;
      }));
      setInsights(enriched);
      if (enriched.length === 0) {
        setFlash('Aucun prestataire compatible n’a été trouvé pour cette demande.');
      } else {
        setFlash('');
      }
    } catch (err) {
      setAnalysis(null);
      setInsights([]);
      setError(err instanceof ApiError ? err.message : 'L’analyse est momentanément indisponible.');
    } finally {
      setAnalyzing(false);
    }
  }, [missionsByProvider]);

  const chooseRequest = (publicId: string | null) => {
    setSelected(publicId);
    setAnalysis(null);
    setInsights([]);
    setCompared([]);
    setDecisionMode(null);
    setDecisionNote('');
  };

  const decide = async () => {
    if (!selected || !decisionMode) return;
    if (decisionMode === 'reject' && decisionNote.trim().length < 5) {
      setError('Indiquez le motif du refus (5 caractères minimum).');
      return;
    }
    setDecisionBusy(true);
    setError('');
    try {
      await assistantApi.decide(selected, {
        action: decisionMode,
        ...(decisionNote.trim() ? { note: decisionNote.trim() } : {}),
      });
      setNotice(decisionMode === 'accept' ? 'Proposition acceptée et décision enregistrée.' : 'Proposition refusée et motif enregistré.');
      setDecisionMode(null);
      setDecisionNote('');
      await analyze(selected);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Décision impossible.');
    } finally {
      setDecisionBusy(false);
    }
  };

  const toggleCompare = (publicId: string) => {
    setCompared((prev) => prev.includes(publicId)
      ? prev.filter((id) => id !== publicId)
      : prev.length >= 3 ? prev : [...prev, publicId]);
  };

  const retain = (provider: ProviderInsight) => {
    if (!selected) return;
    navigate(`/espace-operations/prestataires?attribuer=${encodeURIComponent(selected)}&prestataire=${encodeURIComponent(provider.publicId)}`);
  };

  const request = analysis
    ? requests.find((r) => r.publicId === analysis.request.publicId) ?? null
    : requests.find((r) => r.publicId === selected) ?? null;

  return (
    <>
      <AgentPageHead title="Assistant intelligent" />
      <p className="ops-ai-disclaimer ops-ai-intro">
        L’assistance intelligente facilite l’analyse et la prise de décision. La décision finale appartient toujours à l’utilisateur habilité.
      </p>

      {/* Emplacement réservé : le message temporaire ne décale aucun autre élément. */}
      <div className="ops-ai-flash" role="status" aria-live="polite">
        {flash ? <span className="ops-ai-flash__msg">{flash}</span> : null}
      </div>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--info">{notice}</div> : null}

      {loading ? <AgentSpinner label="Chargement des demandes validées…" /> : null}

      {!loading ? (
        <div className="ops-ai-layout">
          <div className="ops-filters">
            <div className="ops-filters__row">
              <label className="cp-field ops-filter-search">
                <span>Recherche dans les demandes validées</span>
                <input
                  className="cp-input"
                  placeholder="Références, client, objet, secteur…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') setSearchInput(searchInput); }}
                />
              </label>
              <label className="cp-field">
                <span>Secteur</span>
                <select className="cp-select" value={sectorFilter} onChange={(e) => setSectorFilter(e.target.value)}>
                  <option value="">Tous les secteurs</option>
                  {sectors.map((sector) => <option key={sector} value={sector}>{sector}</option>)}
                </select>
              </label>
              <label className="cp-field">
                <span>Localisation</span>
                <select className="cp-select" value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}>
                  <option value="">Toutes les zones</option>
                  {areas.map((area) => <option key={area} value={area}>{area}</option>)}
                </select>
              </label>
            </div>
            <div className="ops-filters__actions">
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setSearchInput(searchInput)}>
                <Search size={14} /> Rechercher
              </button>
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setSearchInput(''); setSectorFilter(''); setAreaFilter(''); }}>
                <RotateCcw size={14} /> Réinitialiser
              </button>
              <span className="cp-hint">{visible.length} demande(s) validée(s)</span>
            </div>
          </div>
        <div className="ops-empty-gap" />

          <aside className="cp-card ops-ai-side">
            <div className="cp-card__head">
              <div><h2>Demandes à attribuer</h2><p>Dossiers validés par les opérations.</p></div>
              <span className="cp-hint">{visible.length}</span>
            </div>
            <div className="ops-ai-side__body">
              {visible.length === 0 ? (
                <p className="cp-hint">Aucune demande validée en attente d’attribution.</p>
              ) : (
                <ul className="ops-ai-list">
                  {visible.map((r) => (
                    <li key={r.publicId}>
                      <button
                        type="button"
                        className={`ops-ai-item${selected === r.publicId ? ' is-active' : ''}`}
                        onClick={() => chooseRequest(r.publicId)}
                      >
                        <span className="ops-ai-item__top">
                          <strong>{r.reference}</strong>
                          <StatusPill status={r.status} label={statusLabel('request', r.status)} />
                        </span>
                        <span className="ops-ai-item__title">{r.title}</span>
                        <small>{clientName(r)} · {r.categoryName || 'Secteur non précisé'} · {formatDate(r.createdAt)}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>

          <div className="ops-ai-main">
            {!selected ? (
                              <div className="assistant-start">
                  <AgentEmpty title="Sélectionnez une demande" hint="Choisissez un dossier validé puis cliquez sur « Démarrer » pour lancer l’analyse." />
                </div>
            ) : null}

            {selected && !analyzing && (!analysis || !summaryOpen) ? (
              <div className="assistant-start">
                <p>La demande sélectionnée est prête à être analysée. L’IA propose des prestataires ; vous gardez la décision.</p>
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void analyze(selected)}>
                  <Play size={14} /> Démarrer l’analyse
                </button>
              </div>
            ) : null}

            {selected && analyzing ? <AgentSpinner label="Analyse de la demande et recherche des prestataires…" /> : null}

            {selected && !analyzing && analysis ? (
              <>
                {summaryOpen ? (
                <section className="cp-card ops-ai-summary">
                  <div className="cp-card__head">
                    <div>
                      <h2><Bot size={17} /> Synthèse de l’analyse</h2>
                      <p>{analysis.request.reference || analysis.request.publicId} · {analysis.request.title}</p>
                    </div>
                                        <div className="ops-filters__actions">
                      <span className="ops-ai-score">
                        {analysis.completeness}% complétude
                        <button type="button" className="cp-icon-btn" onClick={() => setSummaryOpen(false)} aria-label="Fermer la synthèse" title="Fermer la synthèse">
                          <X size={14} />
                        </button>
                      </span>
                    </div>
                  </div>
                  <div className="cp-card__body">
                    <p className="ops-description">{analysis.summary}</p>
                    <div className="ops-ai-facts">
                      <span><FileText size={14} /> Client : {analysis.request.clientName || clientName(request ?? { publicId: '', reference: '', title: '', status: '' } as unknown as RequestItem)}</span>
                      <span>Secteur : {analysis.request.categoryName || '—'}</span>
                      <span>Localisation : {analysis.request.location || '—'}</span>
                      <span>KYC client : {analysis.request.kycStatus || 'non renseigné'}</span>
                    </div>
                    <div className="ops-ai-facts" style={{ marginTop: 8 }}>
                      <span>
                        Centre d’appels : {analysis.request.takenInCharge
                          ? `dossier pris en charge${analysis.request.assignedAgent?.name ? ` par ${analysis.request.assignedAgent.name}` : analysis.request.assignedAgent?.publicId ? ` par ${analysis.request.assignedAgent.publicId}` : ''}`
                          : 'aucune prise en charge enregistrée'}
                      </span>
                      <span>
                        KYC : une prise en charge ne vaut ni validation ni rejet — la décision reste humaine.
                      </span>
                    </div>
                    {analysis.findings.length > 0 ? (
                      <details className="ops-ai-findings">
                        <summary>{analysis.findings.length} point(s) de contrôle examiné(s)</summary>
                        <ul>
                          {analysis.findings.slice(0, 8).map((finding) => (
                            <li key={finding.id} className={`is-${finding.level}`}>
                              <strong>{finding.field}</strong> — {finding.message}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                    <div className="ops-ai-decision">
                      {analysis.decision ? (
                        <div className={`cp-alert cp-alert--${analysis.decision.action === 'reject' ? 'warning' : 'success'}`}>
                          Proposition {analysis.decision.action === 'accept' ? 'acceptée' : analysis.decision.action === 'reject' ? 'refusée' : 'traitée'}
                          {analysis.decision.note ? ` · Motif : ${analysis.decision.note}` : ''} · {formatDate(analysis.decision.decidedAt)}
                        </div>
                      ) : (
                        <div className="ops-actions-wrap">
                          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => { setDecisionMode('accept'); setDecisionNote(''); }}>
                            <Check size={14} /> Accepter la proposition
                          </button>
                          <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => { setDecisionMode('reject'); setDecisionNote(''); }}>
                            <X size={14} /> Refuser
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
                ) : null}

                <section className="ops-ai-proposals">
                  <div className="ops-ai-proposals__head">
                    <div>
                      {insights.length === 0 ? (
                        <h2><Sparkles size={16} /> Aucune proposition</h2>
                      ) : (
                        <>
                          <h2><Sparkles size={16} /> Trois prestataires recommandés</h2>
                          <p>Classement par compatibilité réelle avec la demande, qualifications vérifiées.</p>
                        </>
                      )}
                    </div>
                    <span className="cp-hint">{insights.length} proposition(s)</span>
                  </div>

                  {insights.length === 0 ? (
                    <AgentEmpty title="Aucune proposition" hint="Aucun prestataire éligible ne correspond à cette demande." />
                  ) : (
                    <div className="ops-ai-grid">
                      {insights.map((provider, index) => (
                        <article key={provider.publicId} className="cp-card ops-ai-card">
                          <div className="ops-ai-card__rank">#{index + 1}</div>
                          <div className="ops-ai-card__head">
                            <div>
                              <strong>{provider.name}</strong>
                              <small>{provider.yearsExperience ? `${provider.yearsExperience} an(s) d’expérience` : 'Expérience non renseignée'}</small>
                            </div>
                            <span className="ops-ai-match">{provider.matchScore}%</span>
                          </div>
                          <div className="ops-ai-bar" aria-hidden="true">
                            <span style={{ width: `${Math.max(0, Math.min(100, provider.matchScore))}%` }} />
                          </div>
                          <dl className="ops-ai-meta">
                            <div><dt>Compétences</dt><dd>{provider.areas.length ? provider.areas.slice(0, 4).join(', ') : provider.profile?.specialties.map((s) => s.name).slice(0, 4).join(', ') || '—'}</dd></div>
                            <div><dt>Localisation</dt><dd>{provider.location}</dd></div>
                            <div><dt>Disponibilité</dt><dd>{provider.availability}</dd></div>
                            <div><dt>Missions antérieures</dt><dd>{provider.doneMissions} terminée(s)</dd></div>
                            <div><dt>Évaluations</dt><dd>{provider.doneMissions > 0 ? `${provider.doneMissions} mission(s) réalisée(s)` : 'Aucune évaluation'}</dd></div>
                          </dl>
                          {provider.reasons.length > 0 ? (
                            <ul className="ops-ai-reasons">
                              {provider.reasons.slice(0, 4).map((reason) => <li key={reason}>{reason}</li>)}
                            </ul>
                          ) : null}
                          <div className="ops-ai-card__actions">
                            <button
                              type="button"
                              className={`cp-btn cp-btn--sm ${compared.includes(provider.publicId) ? 'cp-btn--primary' : 'cp-btn--ghost'}`}
                              onClick={() => toggleCompare(provider.publicId)}
                            >
                              <Columns3 size={13} /> {compared.includes(provider.publicId) ? 'Comparé' : 'Comparer'}
                            </button>
                            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void openProfile(provider.publicId)}>
                              Consulter le profil
                            </button>
                            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => retain(provider)}>
                              <Check size={13} /> Retenir
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}

                </section>

                {compared.length > 1 ? (
                  <section className="cp-card ops-ai-compare">
                    <div className="cp-card__head">
                      <div><h2><Columns3 size={16} /> Comparaison des propositions</h2><p>Critères objectifs avant décision d’attribution.</p></div>
                      <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setCompared([])}>
                        <X size={14} /> Fermer
                      </button>
                    </div>
                    <div className="cp-card__body ops-compare__wrap">
                      <table className="cp-table ops-truncate">
                        <thead>
                          <tr>
                            <th>Critère</th>
                            {compared.map((id) => <th key={id}>{insights.find((p) => p.publicId === id)?.name ?? id}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          <tr><td>Compatibilité</td>{compared.map((id) => <td key={id}>{insights.find((p) => p.publicId === id)?.matchScore ?? '—'}%</td>)}</tr>
                          <tr><td>Expérience</td>{compared.map((id) => <td key={id}>{insights.find((p) => p.publicId === id)?.yearsExperience ?? '—'} an(s)</td>)}</tr>
                          <tr><td>Compétences</td>{compared.map((id) => <td key={id}>{insights.find((p) => p.publicId === id)?.profile?.specialties.map((s) => s.name).join(', ') || '—'}</td>)}</tr>
                          <tr><td>Localisation</td>{compared.map((id) => <td key={id}>{insights.find((p) => p.publicId === id)?.location ?? '—'}</td>)}</tr>
                          <tr><td>Disponibilité</td>{compared.map((id) => <td key={id}>{insights.find((p) => p.publicId === id)?.availability ?? '—'}</td>)}</tr>
                          <tr><td>Missions terminées</td>{compared.map((id) => <td key={id}>{insights.find((p) => p.publicId === id)?.doneMissions ?? 0}</td>)}</tr>
                          <tr>
                            <td>Décision</td>
                            {compared.map((id) => {
                              const provider = insights.find((p) => p.publicId === id);
                              return <td key={id}>{provider ? <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => retain(provider)}><UserCheck size={13} /> Retenir</button> : '—'}</td>;
                            })}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </section>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      {decisionMode ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Décision sur la proposition">
            <header className="cp-modal__head">
              <div>
                <h2>{decisionMode === 'accept' ? 'Accepter la proposition' : 'Refuser la proposition'}</h2>
                <small>{decisionMode === 'accept' ? 'La décision humaine est enregistrée dans le dossier.' : 'Le motif du refus est obligatoire et conservé.'}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setDecisionMode(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <label className="cp-field">
                <span>{decisionMode === 'reject' ? 'Motif du refus (obligatoire)' : 'Observation (facultative)'}</span>
                <textarea className="cp-textarea" rows={4} value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} placeholder={decisionMode === 'reject' ? 'Expliquez pourquoi cette proposition est refusée…' : 'Précisions éventuelles…'} />
              </label>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setDecisionMode(null)}>Annuler</button>
              <button type="button" className={`cp-btn cp-btn--${decisionMode === 'reject' ? 'danger' : 'primary'} cp-btn--sm`} disabled={decisionBusy} onClick={() => void decide()}>
                {decisionBusy ? 'Enregistrement…' : decisionMode === 'accept' ? 'Accepter' : 'Refuser'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {profileLoading ? <AgentSpinner label="Chargement du profil…" /> : null}
      {profile ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setProfile(null); }}>
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Profil du prestataire recommandé">
            <header className="cp-modal__head">
              <div>
                <h2>{profile.businessName || `${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() || 'Prestataire'}</h2>
                <small>{profile.legalName || 'Profil professionnel'}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setProfile(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="ops-profile-badges">
                <span className={`cp-badge cp-badge--${profile.kycStatus === 'approved' ? 'success' : 'warning'}`}>
                  KYC : {profile.kycStatus ?? 'non renseigné'}
                </span>
                <span className="cp-badge cp-badge--neutral">{profile.yearsExperience ?? '—'} an(s) d’expérience</span>
              </div>
              {profile.bio ? <p className="ops-description">{profile.bio}</p> : <p className="cp-hint">Présentation non renseignée.</p>}
              <h3>Compétences</h3>
              <div className="ops-chips">
                {profile.specialties.length === 0 ? <span className="cp-hint">Aucune spécialité déclarée.</span> : profile.specialties.map((s) => (
                  <span key={s.id} className="ops-chip">{s.sector ? `${s.sector} · ` : ''}{s.name}</span>
                ))}
              </div>
              <h3>Zones d’intervention</h3>
              <div className="ops-chips">
                {profile.serviceAreas.length === 0 ? <span className="cp-hint">Aucune zone déclarée.</span> : profile.serviceAreas.map((area) => (
                  <span key={area} className="ops-chip">{area}</span>
                ))}
              </div>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setProfile(null)}>Fermer</button>
              <button
                type="button"
                className="cp-btn cp-btn--primary cp-btn--sm"
                onClick={() => {
                  const provider = insights.find((row) => row.publicId === profile.publicId);
                  setProfile(null);
                  if (provider) retain(provider);
                }}
              >
                Retenir ce prestataire
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}
