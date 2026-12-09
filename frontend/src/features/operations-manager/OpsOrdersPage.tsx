// Validation des ordres de mission — responsable des opérations.
// Espace de préparation, génération, signature et transmission : modèle importé
// analysé, PDF conservant les signatures, circuit agent → prestataire →
// opérations → responsable financier, entièrement historisé.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Download,
  Eye,
  FileSignature,
  FileText,
  Loader2,
  PenLine,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { ApiError, apiBlobUrl } from '../../api/client';
import {
  missionsApi,
  type MissionDetail,
  type MissionOrderStatus,
  type MissionOrderTemplate,
} from '../../api/endpoints';
import { formatDate, formatDateTime, formatFcfa, statusLabel, todayInputDate } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentPageHead, AgentSpinner, StatusPill } from '../agent-centre-appel/agent-ui';
import { SignaturePad } from '../prestataire/SignaturePad';

type Section =
  | 'prepare'
  | 'provider_pending'
  | 'provider_signed'
  | 'ops_pending'
  | 'finance_pending'
  | 'finance_validated';

const SECTIONS: { key: Section; label: string; tone: 'neutral' | 'warning' | 'info' | 'success' | 'danger' | 'primary' }[] = [
  { key: 'prepare', label: 'À préparer', tone: 'neutral' },
  { key: 'provider_pending', label: 'Prestataire en attente', tone: 'warning' },
  { key: 'provider_signed', label: 'Prestataire signé', tone: 'info' },
  { key: 'ops_pending', label: 'En attente de signature finale', tone: 'warning' },
  { key: 'finance_pending', label: 'Financier en attente', tone: 'info' },
  { key: 'finance_validated', label: 'Validé financièrement', tone: 'success' },
];

type Action = 'prepare' | 'verify' | 'sign' | 'return' | 'detail' | null;

function asList<T>(res: { items: T[] } | T[] | null): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

function latestOrder(mission: MissionDetail) {
  return [...(mission.orders ?? [])].sort((a, b) => b.version - a.version)[0] ?? null;
}

function sectionOf(mission: MissionDetail): Section {
  const order = latestOrder(mission);
  if (!order?.sentAt) return 'prepare';
  if (!order.providerSignedAt) return 'provider_pending';
  if (!order.opsVerifiedAt) return 'provider_signed';
  if (!order.opsSignedAt || !order.financeSubmittedAt) {
    return order.financeSubmittedAt ? 'finance_pending' : 'ops_pending';
  }
  if (order.financeDecision === 'approved') return 'finance_validated';
  if (order.financeDecision === 'rejected') return 'ops_pending';
  return 'finance_pending';
}

function signatureState(mission: MissionDetail): { label: string; tone: string } {
  const order = latestOrder(mission);
  if (!order?.sentAt) return { label: 'À préparer', tone: 'neutral' };
  if (!order.agentSignedAt) return { label: 'Agent non signé', tone: 'warning' };
  if (!order.providerSignedAt) return { label: 'Attente prestataire', tone: 'warning' };
  if (!order.opsVerifiedAt) return { label: 'Prestataire signé', tone: 'info' };
  if (!order.opsSignedAt) return { label: 'Vérifié', tone: 'info' };
  return { label: 'Toutes signatures', tone: 'success' };
}

function financeState(mission: MissionDetail): { label: string; tone: string } {
  const order = latestOrder(mission);
  if (!order?.financeSubmittedAt) return { label: 'Non transmis', tone: 'neutral' };
  if (order.financeDecision === 'approved') return { label: 'Validé', tone: 'success' };
  if (order.financeDecision === 'rejected') return { label: 'Rejeté', tone: 'danger' };
  return { label: 'En attente de validation', tone: 'warning' };
}

function clientName(mission: MissionDetail): string {
  return `${mission.clientFirstName ?? ''} ${mission.clientLastName ?? ''}`.trim() || '—';
}

function providerName(mission: MissionDetail): string {
  return `${mission.providerFirstName ?? ''} ${mission.providerLastName ?? ''}`.trim() || '—';
}

export function OpsOrdersPage() {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [template, setTemplate] = useState<MissionOrderTemplate | null>(null);
  const [section, setSection] = useState<Section>('prepare');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useAutoDismiss(error, setError);
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('all');

  const [active, setActive] = useState<MissionDetail | null>(null);
  const [action, setAction] = useState<Action>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [orderStatus, setOrderStatus] = useState<MissionOrderStatus | null>(null);

  const [signatureName, setSignatureName] = useState('');
  const [opsSignature, setOpsSignature] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [prepareForm, setPrepareForm] = useState({
    title: '',
    description: '',
    location: '',
    startDate: '',
    endDate: '',
  });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMission, setPreviewMission] = useState<string | null>(null);
  const [templateBusy, setTemplateBusy] = useState(false);

  // Sur mobile, l'aperçu PDF intégré (iframe) n'est pas rendu par les
  // navigateurs : on propose alors l'ouverture et le téléchargement directs.
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 760px)');
    const onChange = (event: MediaQueryListEvent) => setNarrow(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [zonesOpen, setZonesOpen] = useState(false);

  // Les dates déjà enregistrées restent valides si elles ne sont pas modifiées.
  // Toute nouvelle valeur doit être future et la fin strictement postérieure.
  const activeStart = (active?.startDate ?? '').slice(0, 10);
  const activeEnd = (active?.endDate ?? '').slice(0, 10);
  const preparationStartChanged = prepareForm.startDate !== activeStart;
  const preparationEndChanged = prepareForm.endDate !== activeEnd;
  const preparationDateError = (() => {
    if (!preparationStartChanged && !preparationEndChanged) return '';
    const today = todayInputDate();
    if (preparationStartChanged && prepareForm.startDate && prepareForm.startDate < today) {
      return "La date de début de la mission doit être aujourd'hui ou une date future.";
    }
    if (preparationEndChanged && prepareForm.endDate && prepareForm.endDate < today) {
      return "La date de fin de la mission doit être aujourd'hui ou une date future.";
    }
    if (prepareForm.startDate && prepareForm.endDate && prepareForm.endDate <= prepareForm.startDate) {
      return 'La date de fin doit être strictement postérieure à la date de début de la mission.';
    }
    return '';
  })();
  const today = todayInputDate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [missionRes, templateRes] = await Promise.all([
        missionsApi.list({ scope: 'all', page: 1, pageSize: 100 }),
        missionsApi.orderTemplate().catch(() => null),
      ]);
      setMissions(asList(missionRes));
      if (templateRes) setTemplate(templateRes);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste des missions indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Compteurs réels indépendants de la recherche ; les lignes appliquent les filtres.
  const totals = useMemo(() => {
    const map = new Map<Section, number>();
    for (const key of SECTIONS.map((row) => row.key)) map.set(key, 0);
    for (const mission of missions) {
      const key = sectionOf(mission);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [missions]);

  const grouped = useMemo(() => {
    const map = new Map<Section, MissionDetail[]>();
    for (const key of SECTIONS.map((row) => row.key)) map.set(key, []);
    const cutoff = period === 'all'
      ? null
      : (() => { const d = new Date(); d.setDate(d.getDate() - Number(period)); return d; })();
    const term = search.trim().toLowerCase();
    for (const mission of missions) {
      if (cutoff && mission.createdAt && new Date(mission.createdAt) < cutoff) continue;
      if (term && ![mission.publicId, mission.title, mission.requestReference, mission.providerFirstName, mission.providerLastName, mission.clientFirstName, mission.clientLastName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))) continue;
      map.get(sectionOf(mission))?.push(mission);
    }
    return map;
  }, [missions, search, period]);

  const rows = grouped.get(section) ?? [];

  const loadStatus = useCallback(async (publicId: string) => {
    try {
      setOrderStatus(await missionsApi.orderStatus(publicId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'État de l’ordre indisponible.');
    }
  }, []);

  const openAction = async (mission: MissionDetail, next: Action) => {
    setActive(mission);
    setAction(next);
    setError('');
    setNotice('');
    setReturnReason('');
    setOrderStatus(null);
    setPrepareForm({
      title: mission.title ?? '',
      description: mission.description ?? '',
      location: mission.location ?? '',
      startDate: mission.startDate ? mission.startDate.slice(0, 10) : '',
      endDate: mission.endDate ? mission.endDate.slice(0, 10) : '',
    });
    if (next === 'verify' || next === 'sign' || next === 'detail' || next === 'prepare') {
      setDetailLoading(true);
      try {
        const detail = await missionsApi.get(mission.publicId);
        setActive(detail);
        await loadStatus(detail.publicId);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Ordre indisponible.');
      } finally {
        setDetailLoading(false);
      }
    }
  };

  const refreshAfter = async (message: string) => {
    setNotice(message);
    setActive(null);
    setAction(null);
    await load();
  };

  const prepareOrder = async () => {
    if (!active) return;
    setAction('prepare');
    setDetailLoading(true);
    try {
      const detail = await missionsApi.get(active.publicId);
      setActive(detail);
      await loadStatus(detail.publicId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Préparation impossible.');
    } finally {
      setDetailLoading(false);
    }
  };

  const generatePdf = async (publicId: string, openPreview = true) => {
    setBusy(true);
    setError('');
    try {
      const url = await apiBlobUrl(`/missions/${publicId}/order.pdf`, 'application/pdf');
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(url);
      setPreviewMission(publicId);
      if (openPreview) setAction(null);
      setNotice('PDF généré depuis le modèle actif et les données du dossier.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Génération du PDF impossible.');
    } finally {
      setBusy(false);
    }
  };

  const downloadPdf = async (publicId: string) => {
    setBusy(true);
    setError('');
    try {
      await missionsApi.downloadOrderPdf(publicId);
      setNotice('PDF téléchargé.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléchargement impossible.');
    } finally {
      setBusy(false);
    }
  };

  const downloadOrderTemplatePdf = async () => {
    try {
      await missionsApi.downloadOrderTemplatePdf();
      setNotice('Modèle PDF téléchargé.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléchargement du modèle impossible.');
    }
  };

  const savePreparation = async () => {
    if (!active) return;
    if (preparationDateError) {
      setError(preparationDateError);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await missionsApi.updateMissionDetails(active.publicId, {
        ...(prepareForm.title.trim() ? { title: prepareForm.title.trim() } : {}),
        ...(prepareForm.description.trim() ? { description: prepareForm.description.trim() } : {}),
        ...(prepareForm.location.trim() ? { location: prepareForm.location.trim() } : {}),
        startDate: prepareForm.startDate || null,
        endDate: prepareForm.endDate || null,
      });
      await refreshAfter('Ordre de mission préparé : le contenu enregistré sera utilisé pour le PDF et la signature.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Préparation impossible.');
    } finally {
      setBusy(false);
    }
  };

  const verifySignature = async () => {
    if (!active) return;
    setBusy(true);
    setError('');
    try {
      await missionsApi.verifyOrderSignature(active.publicId);
      await loadStatus(active.publicId);
      setNotice('Signature du prestataire vérifiée et consignée.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Vérification impossible.');
    } finally {
      setBusy(false);
    }
  };

  const signOrder = async () => {
    if (!active) return;
    if (signatureName.trim().length < 3) {
      setError('Renseignez votre nom et prénom pour signer l’ordre.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await missionsApi.signOrderByOperations(active.publicId, signatureName.trim(), opsSignature ?? undefined);
      setOpsSignature(null);
      await refreshAfter('Signature finale apposée. L’ordre peut être transmis au responsable financier.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Signature impossible.');
    } finally {
      setBusy(false);
    }
  };

  const returnOrder = async () => {
    if (!active) return;
    setBusy(true);
    setError('');
    try {
      await missionsApi.returnOrderForCorrection(active.publicId, returnReason.trim());
      await refreshAfter('Ordre retourné pour correction. Le prestataire et les opérations sont informés.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Retour impossible.');
    } finally {
      setBusy(false);
    }
  };

  const transmitToFinance = async (target?: MissionDetail) => {
    const mission = target ?? active;
    if (!mission) return;
    setBusy(true);
    setError('');
    try {
      await missionsApi.submitOrderToFinance(mission.publicId);
      await refreshAfter('Ordre transmis au responsable financier pour validation.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Transmission impossible.');
    } finally {
      setBusy(false);
    }
  };

  const importTemplate = async (file: File) => {
    setTemplateBusy(true);
    setError('');
    try {
      const result = await missionsApi.importOrderTemplateImage(file);
      setTemplate(result.content);
      setZonesOpen(true);
      const zoneCount = result.zones?.length ?? result.content.importedZones?.length ?? 0;
      setNotice(
        `Modèle importé (${result.importedWidth ?? '?'} × ${result.importedHeight ?? '?'} px) : ${zoneCount} rubriques reconnues. Il sert désormais de référence pour les ordres de mission.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import du modèle impossible.');
    } finally {
      setTemplateBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removeTemplate = async () => {
    setTemplateBusy(true);
    setError('');
    try {
      const result = await missionsApi.removeOrderTemplateImage();
      setTemplate(result.content);
      setZonesOpen(false);
      setNotice('Modèle importé supprimé : le modèle ALL BUSINESS par défaut est de nouveau utilisé.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression du modèle impossible.');
    } finally {
      setTemplateBusy(false);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setPeriod('all');
  };

  const canVerify = Boolean(latestOrder(active ?? ({} as MissionDetail))?.providerSignedAt);
  const canSign = Boolean(latestOrder(active ?? ({} as MissionDetail))?.opsVerifiedAt);
  const alreadySigned = Boolean(latestOrder(active ?? ({} as MissionDetail))?.opsSignedAt);
  const alreadySubmitted = Boolean(latestOrder(active ?? ({} as MissionDetail))?.financeSubmittedAt);

  return (
    <>
      <AgentPageHead title="Validation des ordres de mission" />
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importTemplate(file);
        }}
      />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      {template ? (
        <section className="cp-card ops-template-card">
          <div className="cp-card__head">
            <div>
              <h2><FileSignature size={16} /> Modèle d’ordre de mission actif</h2>
              <p>
                {template.importedImageName
                  ? `Modèle importé « ${template.importedImageName} » — ${template.importedZones?.length ?? 0} rubrique(s) reconnue(s).`
                  : 'Modèle ALL BUSINESS par défaut. Importez une photo pour utiliser votre propre modèle.'}
              </p>
            </div>
            <div className="ops-actions-wrap">
              {template.importedZones?.length ? (
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setZonesOpen((value) => !value)}>
                  <Eye size={14} /> {zonesOpen ? 'Masquer les rubriques' : 'Voir la structure'}
                </button>
              ) : null}
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={templateBusy} onClick={() => fileRef.current?.click()}>
                <Upload size={14} /> {template.importedImageName ? 'Remplacer le modèle' : 'Ajouter un modèle'}
              </button>
              {template.importedImageName ? (
                <button type="button" className="cp-btn cp-btn--danger cp-btn--sm ops-import-delete" disabled={templateBusy} onClick={() => void removeTemplate()}>
                  <Trash2 size={14} /> Supprimer
                </button>
              ) : null}
            </div>
          </div>
          {zonesOpen && template.importedZones?.length ? (
            <div className="cp-card__body ops-template-zones">
              {template.importedZones.map((zone) => (
                <span key={zone.key} className="ops-chip">
                  {zone.label} · {Math.round(zone.y * 100)} %
                </span>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="ops-step-badges ops-orders-badges" role="tablist" aria-label="Étapes des ordres de mission">
        {SECTIONS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={section === item.key}
            className={`cpb-step-badge cpb-step-badge--${item.tone}${section === item.key ? ' is-active' : ''}`}
            style={{ cursor: 'pointer' }}
            onClick={() => setSection(item.key)}
          >
            <span className="cpb-step-badge__icon">
              {item.tone === 'success' ? <CheckCircle2 size={15} /> : item.tone === 'danger' || item.tone === 'warning' ? <AlertTriangle size={15} /> : item.tone === 'info' ? <FileText size={15} /> : <FileSignature size={15} />}
            </span>
            <span className="cpb-step-badge__text">
              <strong>{totals.get(item.key) ?? 0}</strong>
              <small>{item.label}</small>
            </span>
          </button>
        ))}
      </div>

      <div className="cp-toolbar ops-filter-bar">
        <label className="cp-field ops-filter-search">
          <span>Recherche</span>
          <div className="ops-search-line">
            <input
              className="cp-input"
              placeholder="Référence, client, prestataire, objet…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') setSearch(searchInput); }}
            />
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setSearch(searchInput)}>
              <Search size={14} /> Rechercher
            </button>
            <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={resetFilters}>
              <RotateCcw size={14} /> Réinitialiser
            </button>
          </div>
        </label>
        <label className="cp-field">
          <span>Période</span>
          <select className="cp-select" value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="all">Toutes les périodes</option>
            <option value="7">7 derniers jours</option>
            <option value="30">30 derniers jours</option>
            <option value="90">90 derniers jours</option>
          </select>
        </label>
      </div>

      {loading ? <AgentSpinner label="Chargement des ordres…" /> : null}
      {!loading && missions.length === 0 ? (
        <AgentEmpty title="Aucun ordre de mission" hint="Attribuez un prestataire à une demande validée pour créer l’ordre." />
      ) : null}
      {!loading && missions.length > 0 && rows.length === 0 ? <AgentNoResult /> : null}

      {!loading && rows.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table ops-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Client</th>
                <th>Prestataire</th>
                <th>Date</th>
                <th>Statut de signature</th>
                <th>Statut financier</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((mission) => {
                const order = latestOrder(mission);
                const sig = signatureState(mission);
                const fin = financeState(mission);
                return (
                  <tr key={mission.publicId}>
                    <td data-label="Référence">
                      <strong>{mission.publicId}</strong>
                      <div className="cp-hint">{mission.title || mission.requestReference || '—'}</div>
                    </td>
                    <td data-label="Client">{clientName(mission)}</td>
                    <td data-label="Prestataire">{providerName(mission)}</td>
                    <td data-label="Date">
                      {formatDate(mission.createdAt)}
                      <div className="cp-hint">{formatFcfa(mission.amount)}</div>
                    </td>
                    <td data-label="Statut de signature">
                      <span className={`cp-badge cp-badge--${sig.tone}`}>{sig.label}</span>
                      {order?.returnedForCorrectionAt ? <div className="cp-hint">Retourné pour correction</div> : null}
                    </td>
                    <td data-label="Statut financier">
                      <span className={`cp-badge cp-badge--${fin.tone}`}>{fin.label}</span>
                    </td>
                    <td data-label="Actions" className="ops-table__actions">
                      <div className="ops-actions-wrap">
                        <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => void openAction(mission, 'detail')}>
                          <FileText size={14} /> Consulter
                        </button>
                        {section === 'prepare' ? (
                          <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void openAction(mission, 'prepare')}>
                            <PenLine size={14} /> Préparer
                          </button>
                        ) : null}
                        {['prepare', 'provider_signed', 'ops_pending'].includes(section) ? (
                          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={busy} onClick={() => void generatePdf(mission.publicId)}>
                            <RefreshCw size={14} /> Générer
                          </button>
                        ) : null}
                        <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={busy} onClick={() => void generatePdf(mission.publicId)}>
                          <Eye size={14} /> Voir le PDF
                        </button>
                        <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={busy} onClick={() => void downloadPdf(mission.publicId)}>
                          <Download size={14} /> Télécharger
                        </button>
                        {section === 'provider_signed' ? (
                          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void openAction(mission, 'verify')}>
                            <ShieldCheck size={14} /> Vérifier la signature
                          </button>
                        ) : null}
                        {section === 'ops_pending' && !alreadySignedFor(mission) ? (
                          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void openAction(mission, 'sign')}>
                            <FileSignature size={14} /> Signer
                          </button>
                        ) : null}
                        {section === 'ops_pending' && alreadySignedFor(mission) ? (
                          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy} onClick={() => void transmitToFinance(mission)}>
                            <Send size={14} /> Transmettre au financier
                          </button>
                        ) : null}
                        {['provider_signed', 'ops_pending', 'finance_pending'].includes(section) ? (
                          <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => void openAction(mission, 'return')}>
                            <Undo2 size={14} /> Retourner
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {detailLoading ? <AgentSpinner label="Ouverture de l’ordre…" /> : null}

      {/* Consulter / préparer / vérifier / signer / retourner */}
      {active && action ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) { setAction(null); } }}>
          <section className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Ordre de mission">
            <header className="cp-modal__head">
              <div>
                <h2>{action === 'prepare' ? 'Préparer l’ordre de mission'
                  : action === 'verify' ? 'Vérifier la signature du prestataire'
                    : action === 'sign' ? 'Signer l’ordre de mission'
                      : action === 'return' ? 'Retourner pour correction'
                        : 'Consulter le dossier de mission'}</h2>
                <small>{active.publicId} · {clientName(active)} · {providerName(active)}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setAction(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="ops-meta">
                <div><span>Statut</span><StatusPill status={active.status} label={statusLabel('mission', active.status)} /></div>
                <div><span>Client</span><strong>{clientName(active)}</strong></div>
                <div><span>Prestataire</span><strong>{providerName(active)}</strong></div>
                <div><span>Montant</span><strong>{formatFcfa(active.amount)}</strong></div>
                <div><span>Acompte</span><strong>{formatFcfa(active.depositAmount)}</strong></div>
                <div><span>Commission</span><strong>{active.commissionRatePct} %</strong></div>
                <div><span>Début</span><strong>{formatDate(active.startDate)}</strong></div>
                <div><span>Fin</span><strong>{formatDate(active.endDate)}</strong></div>
              </div>

              {orderStatus?.missing?.length ? (
                <div className="cp-alert cp-alert--warning">
                  <AlertTriangle size={14} /> Informations absentes du dossier : {orderStatus.missing.join(', ')}. Complétez-les avant de générer le document.
                </div>
              ) : null}

              <div className="ops-signature-steps">
                {[
                  ['Agent du centre d’appel', orderStatus?.steps.agentSigned],
                  ['Ordre envoyé', orderStatus?.steps.sent],
                  ['Prestataire', orderStatus?.steps.providerSigned],
                  ['Vérification opérations', orderStatus?.steps.opsVerified],
                  ['Signature finale opérations', orderStatus?.steps.opsSigned],
                  ['Transmis au financier', orderStatus?.steps.financeSubmitted],
                  ['Validé financièrement', orderStatus?.steps.financeValidated],
                ].map(([label, done]) => (
                  <span key={String(label)} className={`ops-step${done ? ' is-done' : ''}`}>
                    {done ? <CheckCircle2 size={14} /> : <span className="ops-step__dot" aria-hidden="true" />}
                    {String(label)}
                  </span>
                ))}
              </div>

              {action === 'detail' ? (
                <>
                  <h3><FileText size={14} /> Contenu de l’ordre</h3>
                  <div className="ops-order-content">
                    <p><strong>Objet :</strong> {latestOrder(active)?.content?.service?.title || active.title || '—'}</p>
                    <p><strong>Description :</strong> {latestOrder(active)?.content?.service?.description || active.description || '—'}</p>
                    <p><strong>Lieu :</strong> {latestOrder(active)?.content?.location || active.location || '—'}</p>
                    <p><strong>Dates :</strong> {formatDate(latestOrder(active)?.content?.dates?.start ?? active.startDate)} → {formatDate(latestOrder(active)?.content?.dates?.end ?? active.endDate)}</p>
                    <p><strong>Conditions :</strong> {latestOrder(active)?.content?.paymentTerms || '—'}</p>
                  </div>
                  <h3><FileSignature size={14} /> Historique des signatures</h3>
                  <div className="ops-signatures">
                    <div className="ops-signature-card">
                      <span>Agent ALL BUSINESS</span>
                      <strong>{latestOrder(active)?.agentSignerName || 'Non signé'}</strong>
                      <small>{latestOrder(active)?.agentSignedAt ? formatDateTime(latestOrder(active)?.agentSignedAt) : 'Signature attendue'}</small>
                    </div>
                    <div className="ops-signature-card">
                      <span>Prestataire</span>
                      <strong>{latestOrder(active)?.providerSignerName || 'Non signé'}</strong>
                      <small>{latestOrder(active)?.providerSignedAt ? formatDateTime(latestOrder(active)?.providerSignedAt) : 'Signature attendue'}</small>
                    </div>
                    <div className="ops-signature-card">
                      <span>Responsable des opérations</span>
                      <strong>{latestOrder(active)?.opsSignerName || 'Non signé'}</strong>
                      <small>{latestOrder(active)?.opsSignedAt ? formatDateTime(latestOrder(active)?.opsSignedAt) : 'Signature finale attendue'}</small>
                    </div>
                    <div className="ops-signature-card">
                      <span>Responsable financier</span>
                      <strong>
                        {latestOrder(active)?.financeDecision === 'approved'
                          ? latestOrder(active)?.financeValidatorName || 'Validé'
                          : latestOrder(active)?.financeDecision === 'rejected'
                            ? 'Rejeté'
                            : 'Non validé'}
                      </strong>
                      <small>{latestOrder(active)?.financeValidatedAt ? formatDateTime(latestOrder(active)?.financeValidatedAt) : 'Validation attendue'}</small>
                    </div>
                  </div>
                  {latestOrder(active)?.correctionReason ? (
                    <div className="cp-alert cp-alert--warning">Retour pour correction : {latestOrder(active)?.correctionReason}</div>
                  ) : null}
                  {latestOrder(active)?.financeReason ? (
                    <div className="cp-alert cp-alert--info">Observation financière : {latestOrder(active)?.financeReason}</div>
                  ) : null}
                  <h3>Historique de la mission</h3>
                  <ul className="ops-history">
                    {(active.history ?? []).slice(-8).reverse().map((row) => (
                      <li key={row.id}>
                        <strong>{statusLabel('mission', row.toStatus)}</strong>
                        <small>{formatDateTime(row.createdAt)}</small>
                        {row.reason ? <p>{row.reason}</p> : null}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}

              {action === 'prepare' ? (
                <>
                  <div className="ops-form-grid">
                    <label className="cp-field"><span>Objet</span><input className="cp-input" value={prepareForm.title} onChange={(e) => setPrepareForm((f) => ({ ...f, title: e.target.value }))} /></label>
                    <label className="cp-field"><span>Lieu</span><input className="cp-input" value={prepareForm.location} onChange={(e) => setPrepareForm((f) => ({ ...f, location: e.target.value }))} /></label>
                    <label className="cp-field"><span>Début</span><input className="cp-input" type="date" min={today} value={prepareForm.startDate} onChange={(e) => setPrepareForm((f) => ({ ...f, startDate: e.target.value }))} /></label>
                    <label className="cp-field"><span>Fin</span><input className="cp-input" type="date" min={today} value={prepareForm.endDate} onChange={(e) => setPrepareForm((f) => ({ ...f, endDate: e.target.value }))} /></label>
                  </div>
                  {preparationDateError ? <div className="cp-alert cp-alert--warning">{preparationDateError}</div> : null}
                  <label className="cp-field" style={{ marginTop: 10 }}>
                    <span>Description de la mission</span>
                    <textarea className="cp-textarea" rows={4} value={prepareForm.description} onChange={(e) => setPrepareForm((f) => ({ ...f, description: e.target.value }))} />
                  </label>
                  <p className="cp-hint">
                    Le modèle actif {template?.importedImageName ? `« ${template.importedImageName} »` : 'ALL BUSINESS'} est utilisé pour générer le PDF.
                    Importez ou remplacez-le depuis le bandeau en haut de la rubrique.
                  </p>
                </>
              ) : null}

              {action === 'verify' ? (
                <>
                  <h3><ShieldCheck size={14} /> Document retourné par le prestataire</h3>
                  <div className="ops-order-content">
                    <p><strong>Signataire :</strong> {latestOrder(active)?.providerSignerName || '—'}</p>
                    <p><strong>Signé le :</strong> {latestOrder(active)?.providerSignedAt ? formatDateTime(latestOrder(active)?.providerSignedAt) : '—'}</p>
                    <p><strong>Réponse du prestataire :</strong> {latestOrder(active)?.response || 'Acceptation signée'}</p>
                    <p><strong>Signature de l’agent :</strong> {latestOrder(active)?.agentSignerName || '—'} · {latestOrder(active)?.agentSignedAt ? formatDateTime(latestOrder(active)?.agentSignedAt) : '—'}</p>
                  </div>
                  {latestOrder(active)?.opsVerifiedAt ? (
                    <div className="cp-alert cp-alert--success">
                      <CheckCircle2 size={14} /> Signature vérifiée le {formatDateTime(latestOrder(active)?.opsVerifiedAt)}.
                    </div>
                  ) : (
                    <div className="cp-alert cp-alert--info">
                      Ouvrez le PDF, vérifiez l’identité et l’état des signatures, puis consignez la vérification.
                    </div>
                  )}
                </>
              ) : null}

              {action === 'sign' ? (
                <>
                  <label className="cp-field">
                    <span>Signature finale — nom et prénom du responsable (obligatoire)</span>
                    <input className="cp-input" value={signatureName} onChange={(e) => setSignatureName(e.target.value)} placeholder="Prénom Nom" autoComplete="off" />
                  </label>
                  <div className="cp-field">
                    <span>Tracé de la signature (recommandé)</span>
                    <SignaturePad onChange={setOpsSignature} disabled={busy} />
                  </div>
                  {!canSign ? (
                    <div className="cp-alert cp-alert--warning">La signature du prestataire doit d’abord être vérifiée.</div>
                  ) : null}
                  {alreadySigned ? (
                    <div className="cp-alert cp-alert--info">Signature finale déjà apposée par {latestOrder(active)?.opsSignerName}.</div>
                  ) : null}
                </>
              ) : null}

              {action === 'return' ? (
                <label className="cp-field">
                  <span>Motif du retour pour correction (obligatoire)</span>
                  <textarea className="cp-textarea" rows={4} value={returnReason} onChange={(e) => setReturnReason(e.target.value)} placeholder="Expliquez les corrections attendues…" />
                </label>
              ) : null}
            </div>
            <footer className="cp-modal__foot">
              <div className="ops-actions-wrap">
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={busy} onClick={() => void generatePdf(active.publicId)}>
                  <Eye size={14} /> Voir le PDF
                </button>
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={busy} onClick={() => void downloadPdf(active.publicId)}>
                  <Download size={14} /> Télécharger
                </button>
                <button
                  type="button"
                  className="cp-btn cp-btn--ghost cp-btn--sm"
                  onClick={() => { setAction(null); navigate(`/espace-operations/dossiers?dossier=${encodeURIComponent(active.requestPublicId ?? '')}`); }}
                >
                  Consulter le dossier
                </button>
                <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => setAction(null)}>Fermer</button>
                {action === 'prepare' ? (
                  <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy || Boolean(preparationDateError)} onClick={() => void savePreparation()}>
                    <CheckCircle2 size={14} /> {busy ? 'Enregistrement…' : 'Enregistrer la préparation'}
                  </button>
                ) : null}
                {action === 'verify' && !latestOrder(active)?.opsVerifiedAt ? (
                  <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy || !canVerify} onClick={() => void verifySignature()}>
                    <ShieldCheck size={14} /> {busy ? 'Vérification…' : 'Vérifier la signature'}
                  </button>
                ) : null}
                {action === 'sign' ? (
                  <>
                    <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy || !canSign || alreadySigned} onClick={() => void signOrder()}>
                      <FileSignature size={14} /> {busy ? 'Signature…' : 'Signer'}
                    </button>
                    {alreadySigned && !alreadySubmitted ? (
                      <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy} onClick={() => void transmitToFinance()}>
                        <Send size={14} /> Transmettre au responsable financier
                      </button>
                    ) : null}
                  </>
                ) : null}
                {action === 'return' ? (
                  <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" disabled={busy || returnReason.trim().length < 5} onClick={() => void returnOrder()}>
                    <Undo2 size={14} /> {busy ? 'Enregistrement…' : 'Retourner pour correction'}
                  </button>
                ) : null}
              </div>
            </footer>
          </section>
        </div>
      ) : null}

      {previewUrl ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setPreviewUrl(null); }}>
          <section className="cp-modal cp-modal--xl ops-pdf-modal" role="dialog" aria-modal="true" aria-label="Aperçu du PDF">
            <header className="cp-modal__head">
              <div><h2>Aperçu de l’ordre de mission</h2><small>{previewMission}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setPreviewUrl(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body ops-pdf-body">
              {narrow ? (
                <div className="ops-pdf-mobile">
                  <iframe title="Ordre de mission PDF" src={previewUrl} className="ops-pdf-frame" />
                  <p>
                    Si l’aperçu intégré ne s’affiche pas sur votre appareil, ouvrez le document dans un nouvel onglet.
                  </p>
                  <div className="ops-pdf-mobile__actions">
                    <a className="cp-btn cp-btn--primary cp-btn--sm" href={previewUrl} target="_blank" rel="noreferrer">
                      <Eye size={14} /> Ouvrir le document
                    </a>
                  </div>
                </div>
              ) : (
                <>
                  <iframe title="Ordre de mission PDF" src={previewUrl} className="ops-pdf-frame" />
                  <p className="ops-pdf-hint">
                    <a href={previewUrl} target="_blank" rel="noreferrer">Ouvrir le document dans un nouvel onglet</a>
                  </p>
                </>
              )}
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setPreviewUrl(null)}>Fermer</button>
              {previewMission ? (
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy} onClick={() => void downloadPdf(previewMission)}>
                  <Download size={14} /> Télécharger
                </button>
              ) : null}
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}

/** Signature finale déjà apposée (utilisé dans la liste). */
function alreadySignedFor(mission: MissionDetail): boolean {
  return Boolean(latestOrder(mission)?.opsSignedAt);
}
