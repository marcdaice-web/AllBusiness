// Vérification KYC — file d'examen du centre d'appels.
// L'agent examine les pièces, demande des compléments, valide ou rejette le
// dossier ; chaque décision reste tracée côté backend (§4.8).
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileSearch,
  FolderOpen,
  RotateCcw,
  Search,
  ShieldCheck,
  ShieldX,
  X,
} from 'lucide-react';
import { ApiError, apiBlobUrl } from '../../api/client';
import { Modal } from '../../components/ui';
import { kycApi, type KycCase, type KycCaseDetail } from '../../api/endpoints';
import { formatDate, formatDateTime, statusLabel } from '../../common/format';
import {
  AgentEmpty,
  AgentNoResult,
  AgentPageHead,
  AgentSpinner,
  AgentStat,
  StatusPill,
} from './agent-ui';
import { markKycSeen } from './dossier-seen';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';

type NormalizedCase = {
  publicId: string;
  caseType: string;
  status: string;
  name: string;
  phone: string;
  email: string;
  rccm: string | null;
  niu: string | null;
  assignedTo?: string | null;
  takenInCharge: boolean;
  createdAt?: string;
  updatedAt?: string;
};

function normalize(c: KycCase): NormalizedCase {
  const person = `${c.first_name ?? ''} ${c.last_name ?? ''}`.trim();
  return {
    publicId: c.publicId ?? c.public_id ?? '',
    caseType: c.caseType ?? c.case_type ?? 'individual',
    status: c.status,
    name: c.business_name || person || c.email || 'Titulaire',
    phone: c.phone ?? '—',
    email: c.email ?? '—',
    rccm: c.rccm ?? null,
    niu: c.niu ?? null,
    assignedTo: c.assigned_agent_name ?? c.assigned_agent_public_id ?? null,
    takenInCharge: Boolean(c.assigned_to),
    createdAt: c.createdAt ?? (c as unknown as { created_at?: string }).created_at,
    updatedAt: (c as unknown as { updated_at?: string }).updated_at,
  };
}

const STATUS_TABS = [
  { value: '', label: 'Tous' },
  { value: 'pending', label: 'En attente' },
  { value: 'in_review', label: 'En cours' },
  { value: 'awaiting_documents', label: 'Compléments' },
  { value: 'approved', label: 'Validés' },
  { value: 'rejected', label: 'Rejetés' },
];

function caseTypeLabel(type: string): string {
  if (type === 'company') return 'Entreprise';
  if (type === 'provider') return 'Prestataire';
  return 'Particulier';
}

/** Libellés français des pièces KYC (aucun code technique affiché). */
const DOCUMENT_LABELS: Record<string, string> = {
  identity_document: "Pièce d'identité",
  identity_document_recto: "Pièce d'identité — recto",
  identity_document_verso: "Pièce d'identité — verso",
  passport: 'Passeport',
  passport_photo_1: 'Passeport — photo 1',
  passport_photo_2: 'Passeport — photo 2',
  proof_of_address: 'Justificatif de domicile',
  company_proof: "Justificatif d'entreprise",
  rccm: 'RCCM',
  niu: 'NIU',
};

const DOCUMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'En attente de vérification',
  validated: 'Validée',
  rejected: 'Rejetée',
  submitted: 'Transmise',
};

export function KycAgentPage() {
  const [rows, setRows] = useState<NormalizedCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice, 3000);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [caseType, setCaseType] = useState('');

  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<KycCaseDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [deciding, setDeciding] = useState(false);
  const [observation, setObservation] = useState('');
  // Visionneuse distincte : elle présente TOUTES les pièces du dossier ensemble,
  // sans fermer ni remplacer la fenêtre principale du dossier.
  const [previewDocs, setPreviewDocs] = useState<{ url: string; name: string; kind: 'image' | 'pdf' }[] | null>(null);
  const [previewBusy, setPreviewBusy] = useState('');
  const [observing, setObserving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await kycApi.queue({ page: 1, pageSize: 100 });
      const list = Array.isArray(res) ? res : res.items ?? [];
      setRows(list.map(normalize));
      setError('');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'La file KYC est indisponible.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const stats = useMemo(() => ({
    total: rows.length,
    pending: rows.filter((c) => c.status === 'pending' || c.status === 'in_review').length,
    approved: rows.filter((c) => c.status === 'approved').length,
    rejected: rows.filter((c) => c.status === 'rejected').length,
  }), [rows]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter((c) => {
      if (status && c.status !== status) return false;
      if (caseType && c.caseType !== caseType) return false;
      if (needle && !`${c.publicId} ${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [rows, search, status, caseType]);

  const openCase = async (publicId: string) => {
    setSelected(publicId);
    // L'examen démarre : le dossier quitte la liste des badges à consulter.
    markKycSeen(publicId);
    // Prise en charge réelle côté serveur : le dossier n'alimente plus le badge.
    void kycApi.takeCharge(publicId).catch(() => undefined);
    setDetail(null);
    setDetailError('');
    setObservation('');
    setDetailLoading(true);
    try {
      setDetail(await kycApi.case(publicId));
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'Le dossier est indisponible.');
    } finally {
      setDetailLoading(false);
    }
  };

  const closeCase = () => { setSelected(null); setDetail(null); setDetailError(''); setObservation(''); };

  const decide = async (decision: string, reason?: string) => {
    if (!selected) return;
    const labels: Record<string, string> = {
      approved: 'valider ce dossier KYC',
      rejected: 'rejeter ce dossier KYC',
      awaiting_documents: 'demander des pièces complémentaires',
      in_review: 'repasser ce dossier en cours de vérification',
    };
    const prompt = decision === 'approved' || decision === 'rejected' || decision === 'awaiting_documents'
      ? `Confirmez-vous vouloir ${labels[decision]} ?`
      : `Confirmez-vous vouloir ${labels[decision] ?? 'modifier'} ?`;
    if (!window.confirm(prompt)) return;
    setDeciding(true);
    try {
      await kycApi.decide(selected, decision, reason);
      setNotice('Décision enregistrée.');
      closeCase();
      await load();
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'La décision n’a pas pu être enregistrée.');
    } finally {
      setDeciding(false);
    }
  };

  const saveObservation = async () => {
    if (!selected) return;
    const note = observation.trim();
    if (note.length < 3) {
      setDetailError('L’observation doit contenir au moins 3 caractères.');
      return;
    }
    setDetailError('');
    setNotice('');
    setObserving(true);
    try {
      await kycApi.observe(selected, note);
      setObservation('');
      setNotice('Observation enregistrée.');
      setDetail(await kycApi.case(selected));
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'L’observation n’a pas pu être enregistrée.');
    } finally {
      setObserving(false);
    }
  };

  const askReason = (decision: 'rejected' | 'awaiting_documents') => {
    const reason = window.prompt(
      decision === 'rejected' ? 'Motif du rejet (visible dans l’historique) :' : 'Pièces complémentaires attendues :',
    );
    if (reason === null) return;
    if (!reason.trim()) {
      setDetailError('Un motif est nécessaire pour cette décision.');
      return;
    }
    void decide(decision, reason.trim());
  };

  return (
    <>
      <AgentPageHead
        eyebrow="Conformité"
        title="Vérification KYC"
        subtitle="Contrôle des identités et des pièces des particuliers, entreprises et prestataires avant autorisation opérationnelle."
      />

      <div className="cp-stats" style={{ marginBottom: 16 }}>
        <AgentStat icon={<FolderOpen size={18} />} label="Dossiers" value={stats.total} />
        <AgentStat icon={<FileSearch size={18} />} label="À examiner" value={stats.pending} foot="En attente ou en cours" tone="warn" />
        <AgentStat icon={<ShieldCheck size={18} />} label="Validés" value={stats.approved} tone="ok" />
        <AgentStat icon={<ShieldX size={18} />} label="Rejetés" value={stats.rejected} tone="danger" />
      </div>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <div className="cp-toolbar">
        <label className="cp-field cp-field--wide" style={{ marginBottom: 0 }}>
          <span>Recherche</span>
          <div className="cp-search">
            <Search size={15} />
            <input
              className="cp-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Référence KYC, nom, téléphone…"
            />
          </div>
        </label>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUS_TABS.map((t) => <option key={t.value || 'all'} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Type de dossier</span>
          <select className="cp-select" value={caseType} onChange={(e) => setCaseType(e.target.value)}>
            <option value="">Tous</option>
            <option value="individual">Particulier</option>
            <option value="company">Entreprise</option>
            <option value="provider">Prestataire</option>
          </select>
        </label>
        <div className="cp-toolbar__actions">
          <button
            type="button"
            className="cp-btn cp-btn--ghost cp-btn--sm cp-toolbar__reset"
            onClick={() => { setSearch(''); setStatus(''); setCaseType(''); }}
          >
            <RotateCcw size={15} /> Réinitialiser
          </button>
        </div>
      </div>

      <span className="cp-hint" style={{ display: 'block', marginBottom: 10 }}>
        {filtered.length} dossier(s) affiché(s)
      </span>

      {loading ? <AgentSpinner label="Chargement des dossiers KYC…" /> : null}
      {!loading && rows.length === 0 ? (
        <AgentEmpty title="Aucun dossier KYC" hint="Les dossiers soumis par les prestataires apparaîtront ici." />
      ) : null}
      {!loading && rows.length > 0 && filtered.length === 0 ? <AgentNoResult /> : null}

      {!loading && filtered.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Titulaire</th>
                <th>Type</th>
                <th>Téléphone</th>
                <th>Soumis le</th>
                <th>Dernière modification</th>
                <th>Statut</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.publicId}>
                  <td className="is-ref">{c.publicId}</td>
                  <td className="is-strong">{c.name}</td>
                  <td className="is-muted">{caseTypeLabel(c.caseType)}</td>
                  <td className="is-muted">{c.phone}</td>
                  <td className="is-muted">{formatDate(c.createdAt)}</td>
                  <td className="is-muted">{formatDate(c.updatedAt ?? c.createdAt)}</td>
                  <td><StatusPill status={c.status} label={statusLabel('kyc', c.status)} /></td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button
                      type="button"
                      className="cp-icon-btn cp-icon-btn--view"
                      title="Consulter le dossier"
                      aria-label={`Consulter le dossier ${c.publicId}`}
                      onClick={() => void openCase(c.publicId)}
                    >
                      <Eye size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {selected ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={closeCase}>
          <div
            className="cp-modal cp-modal--lg"
            role="dialog"
            aria-modal="true"
            aria-label="Dossier KYC"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cp-modal__head">
              <div>
                <h2>Dossier KYC · {selected}</h2>
                <small>Examen des informations et des pièces transmises</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={closeCase} aria-label="Fermer">
                <X size={16} />
              </button>
            </div>
            <div className="cp-modal__body">
              {detailError ? <div className="cp-alert cp-alert--error">{detailError}</div> : null}
              {detailLoading ? <AgentSpinner label="Chargement du dossier…" /> : null}

              {!detailLoading && detail ? (
                <>
                  <div className="cp-form-grid">
                    <div className="cp-field">
                      <span>Titulaire</span>
                      <div>{detail.holder?.businessName || detail.holder?.name || '—'}</div>
                    </div>
                    <div className="cp-field">
                      <span>Type de dossier</span>
                      <div>{caseTypeLabel(detail.caseType ?? 'individual')}</div>
                    </div>
                    <div className="cp-field">
                      <span>Téléphone</span>
                      <div>{detail.holder?.phone ?? '—'}</div>
                    </div>
                    <div className="cp-field">
                      <span>E-mail</span>
                      <div>{detail.holder?.email ?? '—'}</div>
                    </div>
                    <div className="cp-field">
                      <span>Statut</span>
                      <div><StatusPill status={detail.status} label={statusLabel('kyc', detail.status)} /></div>
                    </div>
                    <div className="cp-field">
                      <span>Version</span>
                      <div>{detail.currentVersion ?? (detail as unknown as { version?: number }).version ?? '—'}</div>
                    </div>
                    {detail.rccm ? <div className="cp-field"><span>RCCM</span><div>{detail.rccm}</div></div> : null}
                    {detail.niu ? <div className="cp-field"><span>NIU</span><div>{detail.niu}</div></div> : null}
                  </div>

                  <h3 style={{ margin: '16px 0 8px', fontSize: 13 }}>Pièces transmises</h3>
                  {detail.documents?.length ? (
                    <ul className="plain-list">
                      {detail.documents.map((d) => (
                        <li key={d.id ?? `${d.document_type}-${d.version}`} className="kyc-doc-row">
                          <div className="kyc-doc-row__info">
                            <strong>{DOCUMENT_LABELS[d.document_type] ?? d.document_type}</strong>
                            {d.version ? <small> · version {d.version}</small> : null}
                            {d.status ? <small> · {DOCUMENT_STATUS_LABELS[d.status] ?? d.status}</small> : null}
                            {d.original_name ? <small> · {d.original_name}</small> : null}
                          </div>
                          {d.file_public_id ? (
                            <div className="kyc-doc-row__actions">
                              <button
                                type="button"
                                className="cp-icon-btn cp-icon-btn--view"
                                title="Consulter les documents du dossier"
                                aria-label={`Consulter les documents du dossier (${DOCUMENT_LABELS[d.document_type] ?? d.document_type})`}
                                disabled={previewBusy === d.file_public_id}
                                onClick={async () => {
                                  setPreviewBusy(d.file_public_id!);
                                  setDetailError('');
                                  try {
                                    const docs = (detail.documents ?? []).filter((doc) => doc.file_public_id);
                                    const loaded = await Promise.all(
                                      docs.map(async (doc) => {
                                        const url = await apiBlobUrl(`/kyc/files/${doc.file_public_id}`);
                                        const fileName = doc.original_name ?? doc.document_type;
                                        return {
                                          url,
                                          name: `${DOCUMENT_LABELS[doc.document_type] ?? doc.document_type}${doc.original_name ? ` — ${doc.original_name}` : ''}`,
                                          kind: (/\.pdf$/i.test(fileName) ? 'pdf' : 'image') as 'image' | 'pdf',
                                        };
                                      }),
                                    );
                                    setPreviewDocs(loaded.length ? loaded : null);
                                  } catch (err) {
                                    setDetailError(err instanceof ApiError ? err.message : 'Aperçu indisponible.');
                                  } finally {
                                    setPreviewBusy('');
                                  }
                                }}
                              >
                                <Eye size={15} />
                              </button>
                              <button
                                type="button"
                                className="cp-btn cp-btn--download cp-btn--sm"
                                title="Télécharger ce document"
                                onClick={() => void kycApi.downloadFile(d.file_public_id!, d.original_name ?? d.document_type)}
                              >
                                <Download size={14} /> Télécharger
                              </button>
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="cp-hint">Aucune pièce enregistrée pour ce dossier.</p>
                  )}

                  {detail.decisions?.length ? (
                    <>
                      <h3 style={{ margin: '16px 0 8px', fontSize: 13 }}>Historique des décisions</h3>
                      <ul className="plain-list">
                        {detail.decisions.map((d, i) => (
                          <li key={`${d.version}-${i}`}>
                            <strong>{statusLabel('kyc', d.decision)}</strong>
                            <small> · {formatDateTime(d.created_at)}</small>
                            {d.reason ? <div className="cp-hint">{d.reason}</div> : null}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}

                  <h3 style={{ margin: '16px 0 8px', fontSize: 13 }}>Observations internes</h3>
                  <p className="cp-hint" style={{ marginBottom: 8 }}>
                    Constat de vérification conservé dans le dossier — jamais visible par le client.
                  </p>
                  <textarea
                    className="cp-textarea"
                    rows={3}
                    maxLength={1000}
                    value={observation}
                    onChange={(e) => setObservation(e.target.value)}
                    placeholder="Pièces conformes, mentions illisibles, vérifications complémentaires effectuées…"
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                    <button
                      type="button"
                      className="cp-btn cp-btn--secondary cp-btn--sm"
                      disabled={observing || observation.trim().length < 3}
                      onClick={() => void saveObservation()}
                    >
                      {observing ? 'Enregistrement…' : 'Enregistrer l’observation'}
                    </button>
                  </div>
                  {detail.observations?.length ? (
                    <ul className="plain-list" style={{ marginTop: 10 }}>
                      {detail.observations.map((o) => (
                        <li key={o.id}>
                          <div>{o.note}</div>
                          <small className="cp-hint">
                            {o.author_public_id} · v{o.version} · {formatDateTime(o.created_at)}
                          </small>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              ) : null}
            </div>
            <div className="cp-modal__foot">
              {/* Dossier déjà traité (validé, rejeté ou compléments demandés) :
                  seul « Fermer » reste disponible, pour empêcher toute nouvelle
                  décision involontaire. */}
              {detail && ['approved', 'rejected', 'awaiting_documents'].includes(detail.status) ? (
                <>
                  <span className="cp-hint" style={{ alignSelf: 'center' }}>
                    Dossier déjà traité ({statusLabel('kyc', detail.status)}) — consultation seule.
                  </span>
                  <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={closeCase}>
                    Fermer
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={closeCase}>Fermer</button>
                  <button
                    type="button"
                    className="cp-btn cp-btn--secondary cp-btn--sm"
                    disabled={deciding || !detail}
                    onClick={() => askReason('awaiting_documents')}
                  >
                    Demander des pièces
                  </button>
                  <button
                    type="button"
                    className="cp-btn cp-btn--danger cp-btn--sm"
                    disabled={deciding || !detail}
                    onClick={() => askReason('rejected')}
                  >
                    <ShieldX size={14} /> Rejeter
                  </button>
                  <button
                    type="button"
                    className="cp-btn cp-btn--primary cp-btn--sm"
                    disabled={deciding || !detail}
                    onClick={() => void decide('approved')}
                  >
                    <CheckCircle2 size={14} /> Valider
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Fenêtre distincte : présente les deux documents transmis ensemble.
          Sa fermeture ne quitte jamais le dossier examiné (la fenêtre principale reste ouverte). */}
      <Modal open={Boolean(previewDocs)} title="Documents transmis" onClose={() => setPreviewDocs(null)}>
        {previewDocs ? (
          <div className="kyc-docs-viewer">
            {previewDocs.map((doc, index) => (
              <figure key={`${doc.name}-${index}`} className="kyc-docs-viewer__item">
                <figcaption>{doc.name}</figcaption>
                {doc.kind === 'pdf' ? (
                  <iframe
                    src={doc.url}
                    title={doc.name}
                    style={{ width: '100%', height: '48vh', border: 0, borderRadius: 8, background: '#fff' }}
                  />
                ) : (
                  <img
                    src={doc.url}
                    alt={doc.name}
                    style={{ width: '100%', maxHeight: '48vh', objectFit: 'contain', borderRadius: 8, background: '#fff' }}
                  />
                )}
              </figure>
            ))}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
