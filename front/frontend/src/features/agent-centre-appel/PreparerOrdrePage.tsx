// Préparation des ordres de mission — poste de travail de l'agent.
// L'agent prépare les informations, vérifie les conditions, génère et signe
// l'ordre avant son envoi. Les règles d'éligibilité (KYC validé) restent
// appliquées côté serveur (R1) ; aucun contournement n'est proposé ici.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  Download,
  FileSignature,
  FileText,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  missionsApi,
  providersApi,
  requestsApi,
  type MissionDetail,
  type RequestItem,
} from '../../api/endpoints';
import { formatDate, formatFcfa, statusLabel } from '../../common/format';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import {
  AgentEmpty,
  AgentNoResult,
  AgentPageHead,
  AgentSpinner,
  AgentStat,
  StatusPill,
} from './agent-ui';

interface ProviderOption {
  publicId: string;
  name: string;
  kycStatus: string | null;
}

function clientName(r: RequestItem): string {
  return `${r.clientFirstName ?? ''} ${r.clientLastName ?? ''}`.trim() || 'Client';
}

function providerName(m: MissionDetail): string {
  return `${m.providerFirstName ?? ''} ${m.providerLastName ?? ''}`.trim() || m.providerPublicId;
}

export function PreparerOrdrePage() {
  const navigate = useNavigate();
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice, 3000);

  const [searchInput, setSearchInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '' });

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    requestPublicId: '',
    providerPublicId: '',
    amount: '',
    depositAmount: '',
    commissionRate: '5',
  });

  const [signing, setSigning] = useState<MissionDetail | null>(null);
  const [signatureName, setSignatureName] = useState('');
  const [signError, setSignError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [missionRes, requestRes, providerRes] = await Promise.all([
        missionsApi.list({ page: 1, pageSize: 100 }),
        requestsApi.list({ page: 1, pageSize: 100 }),
        providersApi.list().catch(() => null),
      ]);
      setMissions(Array.isArray(missionRes) ? missionRes : missionRes.items ?? []);
      setRequests(Array.isArray(requestRes) ? requestRes : requestRes.items ?? []);
      setProviders(
        (providerRes?.items ?? []).map((provider) => ({
          publicId: String(provider.public_id),
          name:
            provider.business_name ||
            `${provider.first_name ?? ''} ${provider.last_name ?? ''}`.trim() ||
            String(provider.public_id),
          kycStatus: provider.kyc_status ?? null,
        })),
      );
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les missions sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const eligibleRequests = useMemo(
    () => requests.filter((r) => !['closed', 'cancelled'].includes(r.status)),
    [requests],
  );

  const filtered = useMemo(() => {
    const needle = filters.search.trim().toLowerCase();
    return missions.filter((m) => {
      if (needle) {
        const hay = `${m.publicId} ${m.title ?? ''} ${providerName(m)} ${m.requestReference ?? ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      if (filters.status && m.status !== filters.status) return false;
      return true;
    });
  }, [missions, filters]);

  const stats = useMemo(() => ({
    total: missions.length,
    draft: missions.filter((m) => m.status === 'draft_order').length,
    sent: missions.filter((m) => ['order_sent', 'accepted', 'deposit_pending', 'in_progress'].includes(m.status)).length,
    withoutOrder: missions.filter((m) => !m.orders || m.orders.length === 0).length,
  }), [missions]);

  const apply = () => setFilters({ search: searchInput, status: statusInput });
  const reset = () => {
    setSearchInput(''); setStatusInput('');
    setFilters({ search: '', status: '' });
  };

  const openCreate = () => {
    setCreateError('');
    setForm({ requestPublicId: '', providerPublicId: '', amount: '', depositAmount: '', commissionRate: '5' });
    setCreating(true);
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreateError('');
    setBusy(true);
    try {
      await missionsApi.create({
        requestPublicId: form.requestPublicId.trim(),
        providerPublicId: form.providerPublicId.trim(),
        amount: Number(form.amount),
        commissionRatePct: Number(form.commissionRate),
        ...(form.depositAmount ? { depositAmount: Number(form.depositAmount) } : {}),
      });
      setCreating(false);
      setNotice('Ordre de mission créé. Signez-le avant de le transmettre.');
      await load();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : "L'ordre de mission a été refusé (éligibilité ou KYC).");
    } finally {
      setBusy(false);
    }
  };

  const openSign = (mission: MissionDetail) => {
    setSigning(mission);
    setSignatureName('');
    setSignError('');
  };

  const sign = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!signing) return;
    setSignError('');
    setBusy(true);
    try {
      await missionsApi.sendOrder(signing.publicId, signatureName.trim());
      setNotice(`Ordre de mission ${signing.publicId} signé et transmis au prestataire.`);
      setSigning(null);
      await load();
    } catch (err) {
      setSignError(err instanceof ApiError ? err.message : "Signature ou envoi impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AgentPageHead
        title="Préparation des ordres de mission"
        subtitle="Préparer les informations, vérifier les conditions, générer et signer l’ordre avant sa transmission."
        actions={
          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={openCreate}>
            <Plus size={15} /> Nouvel ordre
          </button>
        }
      />

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <AgentStat icon={<ClipboardList size={18} />} label="Ordres de mission" value={stats.total} foot="Tous les ordres accessibles" />
        <AgentStat icon={<FileText size={18} />} label="Brouillons" value={stats.draft} foot="En attente de signature" tone="warn" />
        <AgentStat icon={<Send size={18} />} label="Transmis" value={stats.sent} foot="Envoyés au prestataire" tone="ok" />
        <AgentStat icon={<ShieldCheck size={18} />} label="Sans ordre" value={stats.withoutOrder} foot="À préparer" tone="danger" />
      </div>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <div className="cp-toolbar">
        <div className="cp-field cp-field--wide" style={{ marginBottom: 0 }}>
          <span>Recherche</span>
          <div className="cp-search-row">
            <div className="cp-search">
              <Search size={15} />
              <input
                className="cp-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') apply(); }}
                placeholder="Référence mission, prestataire, demande…"
              />
            </div>
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={apply}>
              <Search size={15} /> Rechercher
            </button>
          </div>
        </div>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={statusInput} onChange={(e) => setStatusInput(e.target.value)}>
            <option value="">Tous</option>
            <option value="draft_order">Brouillon d’ordre</option>
            <option value="order_sent">Ordre transmis</option>
            <option value="accepted">Accepté</option>
            <option value="in_progress">En cours</option>
            <option value="completed">Terminé</option>
            <option value="cancelled">Annulé</option>
          </select>
        </label>
        <div className="cp-toolbar__actions">
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm cp-toolbar__reset" onClick={reset}>
            <RotateCcw size={15} /> Réinitialiser
          </button>
        </div>
      </div>

      <span className="cp-hint" style={{ display: 'block', marginBottom: 10 }}>
        {filtered.length} ordre(s) affiché(s)
      </span>

      {loading ? <AgentSpinner label="Chargement des ordres de mission…" /> : null}
      {!loading && missions.length === 0 ? (
        <AgentEmpty title="Aucun ordre de mission" hint="Créez un ordre depuis une demande qualifiée." />
      ) : null}
      {!loading && missions.length > 0 && filtered.length === 0 ? <AgentNoResult /> : null}

      {!loading && filtered.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Demande</th>
                <th>Prestataire</th>
                <th>Montant</th>
                <th>Acompte</th>
                <th>Créé le</th>
                <th>Statut</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => {
                const signed = (m.orders ?? []).some((o) => o.agentSignedAt || o.sentAt || o.status === 'sent');
                return (
                  <tr key={m.publicId}>
                    <td className="is-ref">{m.publicId}</td>
                    <td className="is-muted">{m.requestReference ?? m.requestPublicId ?? '—'}</td>
                    <td className="is-strong">{providerName(m)}</td>
                    <td>{formatFcfa(m.amount)}</td>
                    <td className="is-muted">{formatFcfa(m.depositAmount)}</td>
                    <td className="is-muted">{formatDate(m.createdAt)}</td>
                    <td><StatusPill status={m.status} label={statusLabel('mission', m.status)} /></td>
                    <td className="agent-actions">
                      <button
                        type="button"
                        className="cp-btn cp-btn--ghost cp-btn--sm"
                        onClick={() => navigate(`/missions/${m.publicId}`)}
                      >
                        Ouvrir
                      </button>
                      {m.status === 'draft_order' ? (
                        <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => openSign(m)}>
                          <FileSignature size={14} /> Signer et envoyer
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="cp-btn cp-btn--secondary cp-btn--sm"
                          disabled={!signed}
                          onClick={() => void missionsApi.downloadOrderPdf(m.publicId)}
                        >
                          <Download size={14} /> PDF
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {creating ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setCreating(false)}>
          <div className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Nouvel ordre de mission" onClick={(e) => e.stopPropagation()}>
            <div className="cp-modal__head">
              <div>
                <h2>Nouvel ordre de mission</h2>
                <small>Préparer les informations et vérifier les conditions</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setCreating(false)} aria-label="Fermer">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={create}>
              <div className="cp-modal__body">
                {createError ? <div className="cp-alert cp-alert--error">{createError}</div> : null}
                <label className="cp-field">
                  <span>Demande à transformer en mission</span>
                  <select
                    className="cp-select"
                    value={form.requestPublicId}
                    onChange={(e) => setForm((f) => ({ ...f, requestPublicId: e.target.value }))}
                    required
                  >
                    <option value="">— Choisir une demande —</option>
                    {eligibleRequests.map((request) => (
                      <option key={request.publicId} value={request.publicId}>
                        {request.reference} · {request.title} · {clientName(request)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="cp-field">
                  <span>Prestataire affecté</span>
                  <select
                    className="cp-select"
                    value={form.providerPublicId}
                    onChange={(e) => setForm((f) => ({ ...f, providerPublicId: e.target.value }))}
                    required
                  >
                    <option value="">— Choisir un prestataire —</option>
                    {providers.map((provider) => (
                      <option key={provider.publicId} value={provider.publicId}>
                        {provider.name}
                        {provider.kycStatus === 'approved' ? ' · KYC validé' : ' · KYC à vérifier'}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="cp-hint" style={{ marginTop: -6 }}>
                  Le prestataire doit disposer d’un dossier KYC validé (R1). La vérification finale
                  reste effectuée par le serveur.
                </p>
                <div className="cp-form-grid">
                  <label className="cp-field">
                    <span>Montant mission (FCFA)</span>
                    <input
                      className="cp-input"
                      type="number"
                      min={1}
                      value={form.amount}
                      onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                      required
                    />
                  </label>
                  <label className="cp-field">
                    <span>Commission ALL BUSINESS</span>
                    <select
                      className="cp-select"
                      value={form.commissionRate}
                      onChange={(e) => setForm((f) => ({ ...f, commissionRate: e.target.value }))}
                    >
                      {[5, 10, 15, 20, 25, 30].map((rate) => <option key={rate} value={rate}>{rate} %</option>)}
                    </select>
                  </label>
                  <label className="cp-field">
                    <span>Acompte requis (FCFA, optionnel)</span>
                    <input
                      className="cp-input"
                      type="number"
                      min={0}
                      value={form.depositAmount}
                      onChange={(e) => setForm((f) => ({ ...f, depositAmount: e.target.value }))}
                    />
                  </label>
                </div>
                {form.amount && Number(form.amount) > 0 ? (
                  <p className="cp-hint">
                    Commission : <strong>{Math.floor((Number(form.amount) * Number(form.commissionRate)) / 100).toLocaleString('fr-FR')} FCFA</strong>
                    {' · '}Net prestataire : <strong>{(Number(form.amount) - Math.floor((Number(form.amount) * Number(form.commissionRate)) / 100)).toLocaleString('fr-FR')} FCFA</strong>
                  </p>
                ) : null}
              </div>
              <div className="cp-modal__foot">
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setCreating(false)}>Annuler</button>
                <button
                  type="submit"
                  className="cp-btn cp-btn--primary cp-btn--sm"
                  disabled={busy || !form.requestPublicId || !form.providerPublicId || !form.amount}
                >
                  {busy ? 'Création…' : "Créer l'ordre de mission"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {signing ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setSigning(null)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Signer l'ordre de mission" onClick={(e) => e.stopPropagation()}>
            <div className="cp-modal__head">
              <div>
                <h2>Signer l’ordre {signing.publicId}</h2>
                <small>Vérifiez les conditions avant signature électronique</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setSigning(null)} aria-label="Fermer">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={sign}>
              <div className="cp-modal__body">
                {signError ? <div className="cp-alert cp-alert--error">{signError}</div> : null}
                <div className="cp-form-grid">
                  <div className="cp-field"><span>Prestataire</span><div>{providerName(signing)}</div></div>
                  <div className="cp-field"><span>Montant</span><div>{formatFcfa(signing.amount)}</div></div>
                  <div className="cp-field"><span>Acompte requis</span><div>{formatFcfa(signing.depositAmount)}</div></div>
                  <div className="cp-field"><span>Commission</span><div>{signing.commissionRatePct} %</div></div>
                </div>
                <label className="cp-field">
                  <span>Nom de signature de l’agent</span>
                  <input
                    className="cp-input"
                    value={signatureName}
                    onChange={(e) => setSignatureName(e.target.value)}
                    placeholder="Nom et prénom"
                    minLength={3}
                    required
                  />
                </label>
                <p className="cp-hint">
                  La signature engage la conformité du dossier. Le prestataire reçoit l’ordre et
                  doit l’accepter et le signer avant transmission au financier.
                </p>
              </div>
              <div className="cp-modal__foot">
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setSigning(null)}>Annuler</button>
                <button type="submit" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy || signatureName.trim().length < 3}>
                  <FileSignature size={14} /> {busy ? 'Signature…' : 'Signer et envoyer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
