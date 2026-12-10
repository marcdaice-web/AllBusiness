// Vérification KYC des comptes internes — responsables des opérations, agents
// du centre d'appel et responsables financiers. Badges sans numérotation de
// position, examen des pièces, décision motivée, historique et dossier PDF.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, Eye, EyeOff, FileSearch, FileText, ShieldCheck, ShieldX, Users, X } from 'lucide-react';
import { ApiError } from '../../api/client';
import { adminApi, usersApi, type AdminUser, type InternalKycItem } from '../../api/endpoints';

import { Alert, Button, Empty, Input, Modal, PageHeader, Select, Spinner } from '../../components/ui';
import { formatDateTime } from '../../common/format';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import './admin-space.css';

const STATUS_META: Record<string, { label: string; className: string }> = {
  pending: { label: 'En attente', className: 'adm-pill--warn' },
  in_review: { label: 'En cours', className: 'adm-pill--info' },
  awaiting_documents: { label: 'Compléments attendus', className: 'adm-pill--warn' },
  approved: { label: 'Validé', className: 'adm-pill--ok' },
  rejected: { label: 'Rejeté', className: 'adm-pill--danger' },
};

const ROLE_OPTIONS = [
  { value: 'ops_manager', label: 'Responsable des opérations' },
  { value: 'agent_call', label: "Agent du centre d'appel" },
  { value: 'finance_validator', label: 'Responsable financier' },
];

const DOCUMENT_LABELS: Record<string, string> = {
  identity_document: 'Pièce d’identité',
  identity_document_recto: 'Pièce d’identité — recto',
  identity_document_verso: 'Pièce d’identité — verso',
  proof_of_address: 'Justificatif de domicile',
};

function StatusPill({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { label: status, className: 'adm-pill--neutral' };
  return <span className={`adm-pill ${meta.className}`}>{meta.label}</span>;
}

export function AdminKycPage() {
  const [rows, setRows] = useState<InternalKycItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [selected, setSelected] = useState<InternalKycItem | null>(null);
  const [openDoc, setOpenDoc] = useState<{ publicId: string; documentType: string } | null>(null);
  const [detail, setDetail] = useState<AdminUser | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestingPieces, setRequestingPieces] = useState(false);
  const [piecesInput, setPiecesInput] = useState('');

  useAutoDismiss(notice, setNotice);

  // Load KYC rows - depends on refreshKey to auto-reload
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await adminApi.internalKyc());
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les dossiers KYC internes sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [refreshKey]);

  // Auto-refresh every 30 seconds to pick up new submissions
  useEffect(() => {
    const interval = setInterval(() => setRefreshKey((k) => k + 1), 30_000);
    return () => clearInterval(interval);
  }, []);

  // Reset refreshKey when filters change so the list re-fetches with new filter state
  useEffect(() => {
    setRefreshKey((k) => k + 1);
  }, [roleFilter, statusFilter, search]);

  const counts = useMemo(() => {
    const all = rows.filter((r) => !roleFilter || r.roleCode === roleFilter);
    return {
      pending: all.filter((r) => r.status === 'pending' || r.status === 'in_review' || r.status === 'awaiting_documents').length,
      approved: all.filter((r) => r.status === 'approved').length,
      rejected: all.filter((r) => r.status === 'rejected').length,
      total: all.length,
    };
  }, [rows, roleFilter]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (roleFilter && row.roleCode !== roleFilter) return false;
      if (statusFilter && row.status !== statusFilter) return false;
      if (needle && !`${row.name} ${row.email ?? ''} ${row.phone ?? ''}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [rows, roleFilter, statusFilter, search]);

  const openCase = async (row: InternalKycItem) => {
    setSelected(row);
    setDetail(null);
    setDetailError('');
    setReason('');
    setRequestingPieces(false);
    setPiecesInput('');
    setDetailLoading(true);
    try {
      const user = await usersApi.get(row.userPublicId);
      setDetail(user);
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'Fiche indisponible.');
    } finally {
      setDetailLoading(false);
    }
  };

  const decide = async (decision: 'approved' | 'rejected' | 'awaiting_documents' | 'in_review') => {
    if (!selected) return;
    if (decision === 'rejected' && !reason.trim()) {
      setDetailError('Un motif est requis pour rejeter un dossier.');
      return;
    }
    const labels: Record<string, string> = {
      approved: 'valider ce dossier KYC',
      rejected: 'rejeter ce dossier KYC',
      awaiting_documents: 'demander des pièces complémentaires',
      in_review: 'remettre le dossier en cours de vérification',
    };
    if (!window.confirm(`Confirmez-vous vouloir ${labels[decision]} ?`)) return;
    setBusy(true);
    setDetailError('');
    try {
      await adminApi.decideInternalKyc(selected.userPublicId, {
        roleCode: selected.roleCode,
        decision,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      setNotice('Décision enregistrée et conservée dans l’historique.');
      setSelected(null);
      await load();
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'La décision n’a pas pu être enregistrée.');
    } finally {
      setBusy(false);
    }
  };

  const [docUrl, setDocUrl] = useState<string | null>(null);
  const [docLoading, setDocLoading] = useState(false);

  const openDocument = async (doc: { publicId: string }) => {
    if (!detail) return;
    setDetailError('');
    setDocLoading(true);
    try {
      const url = await usersApi.adminDocumentFileUrl(detail.publicId, doc.publicId);
      setDocUrl(url);
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'Consultation impossible.');
    } finally {
      setDocLoading(false);
    }
  };

  useEffect(() => {
    if (openDoc) {
      void openDocument(openDoc);
    } else {
      setDocUrl(null);
    }
  }, [openDoc]);

  const downloadDossier = async (row: InternalKycItem) => {
    setDetailError('');
    try {
      await adminApi.internalKycPdf(row.userPublicId, row.roleCode);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléchargement du dossier impossible.');
    }
  };

  return (
    <div className="adm-page">
      <PageHeader
        title="Vérification KYC"
        subtitle="Contrôle des comptes internes (responsables des opérations, agents du centre d'appel, responsables financiers)."
      />

      {error ? <Alert kind="error">{error}</Alert> : null}
      {notice ? <Alert kind="success">{notice}</Alert> : null}

      <div className="adm-stats">
        <div className="adm-stat adm-stat--amber">
          <span className="adm-stat__icon"><FileSearch size={18} /></span>
          <strong className="adm-stat__value">{counts.pending}</strong>
          <span className="adm-stat__label">En attente de décision</span>
          <span className="adm-stat__foot">À examiner ou compléments attendus</span>
        </div>
        <div className="adm-stat adm-stat--green">
          <span className="adm-stat__icon"><ShieldCheck size={18} /></span>
          <strong className="adm-stat__value">{counts.approved}</strong>
          <span className="adm-stat__label">Dossiers validés</span>
          <span className="adm-stat__foot">Décisions conservées</span>
        </div>
        <div className="adm-stat adm-stat--red">
          <span className="adm-stat__icon"><ShieldX size={18} /></span>
          <strong className="adm-stat__value">{counts.rejected}</strong>
          <span className="adm-stat__label">Dossiers rejetés</span>
          <span className="adm-stat__foot">Motifs tracés</span>
        </div>
        <div className="adm-stat adm-stat--blue">
          <span className="adm-stat__icon"><Users size={18} /></span>
          <strong className="adm-stat__value">{counts.total}</strong>
          <span className="adm-stat__label">Dossiers internes suivis</span>
          <span className="adm-stat__foot">Les trois catégories d’agents</span>
        </div>
      </div>

      <section className="adm-toolbar">
        <div className="adm-toolbar__field" style={{ maxWidth: 320 }}>
          <Input label="Recherche" value={searchInput} onChange={setSearchInput} placeholder="Nom, e-mail, téléphone…" />
        </div>
        <div className="adm-toolbar__select">
          <Select
            label="Rôle"
            value={roleFilter}
            onChange={setRoleFilter}
            allowEmpty
            emptyLabel="Tous les rôles"
            options={ROLE_OPTIONS}
          />
        </div>
        <div className="adm-toolbar__select">
          <Select
            label="Statut"
            value={statusFilter}
            onChange={setStatusFilter}
            allowEmpty
            emptyLabel="Tous les statuts"
            options={[
              { value: 'pending', label: 'En attente' },
              { value: 'in_review', label: 'En cours' },
              { value: 'awaiting_documents', label: 'Compléments attendus' },
              { value: 'approved', label: 'Validés' },
              { value: 'rejected', label: 'Rejetés' },
            ]}
          />
        </div>
        <div className="adm-toolbar__actions">
          <Button onClick={() => setSearch(searchInput.trim())}>Rechercher</Button>
          <Button
            variant="secondary"
            onClick={() => { setSearchInput(''); setSearch(''); setStatusFilter(''); setRoleFilter(''); }}
          >
            Réinitialiser
          </Button>
          <Button variant="secondary" onClick={() => void load()}>Actualiser</Button>
        </div>
      </section>

      {loading ? <Spinner label="Chargement des dossiers KYC internes…" /> : null}
      {!loading && filtered.length === 0 ? <Empty>Aucun dossier KYC interne pour ces filtres.</Empty> : null}

      {!loading && filtered.length > 0 ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Agent interne</th>
                <th>Rôle</th>
                <th>Coordonnées</th>
                <th>Pièces</th>
                <th>Statut KYC</th>
                <th>Dernière décision</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={`${row.userPublicId}-${row.roleCode}`}>
                  <td data-label="Agent interne" className="is-strong">{row.name}</td>
                  <td data-label="Rôle" className="is-muted">{row.roleLabel}</td>
                  <td data-label="Coordonnées" className="is-muted">
                    <div>{row.email ?? '—'}</div>
                    <div>{row.phone ?? '—'}</div>
                  </td>
                  <td data-label="Pièces">{row.documentsCount}</td>
                  <td data-label="Statut KYC"><StatusPill status={row.status} /></td>
                  <td data-label="Dernière décision" className="is-muted">
                    {row.decidedAt ? formatDateTime(row.decidedAt) : '—'}
                    {row.decisionReason ? <div>{row.decisionReason}</div> : null}
                  </td>
                  <td data-label="Actions">
                    <div className="adm-table__actions">
                      <Button variant="secondary" className="btn--sm" onClick={() => void openCase(row)}>
                        Examiner
                      </Button>
                      <Button variant="secondary" className="btn--sm" onClick={() => void downloadDossier(row)}>
                        <FileText size={14} /> PDF
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Modal
        open={openDoc !== null}
        title={`Consultation — ${openDoc?.documentType ?? 'Pièce justificative'}`}
        onClose={() => setOpenDoc(null)}
      >
        {docLoading ? <Spinner label="Chargement de la pièce…" /> : null}
        {!docLoading && docUrl ? (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 300 }}>
            {docUrl.match(/\.(pdf)$/i) ? (
              <iframe src={docUrl} style={{ width: '100%', height: '70vh', border: 'none' }} title="Pièce justificative" />
            ) : (
              <img src={docUrl} alt="Pièce justificative" style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain' }} />
            )}
          </div>
        ) : null}
        {!docLoading && !docUrl ? <p className="adm-note">Aucune pièce à afficher.</p> : null}
        <div className="adm-form-actions" style={{ marginTop: 12 }}>
          <Button variant="ghost" onClick={() => setOpenDoc(null)}><X size={14} /> Fermer</Button>
        </div>
      </Modal>

      <Modal
        open={selected !== null}
        title={`Dossier KYC — ${selected?.name ?? ''}`}
        onClose={() => setSelected(null)}
      >
        {detailError ? <Alert kind="error">{detailError}</Alert> : null}
        {selected ? (
          <>
            <div className="adm-detail-grid">
              <div><label>Rôle concerné</label><div>{selected.roleLabel}</div></div>
              <div><label>E-mail</label><div>{selected.email ?? '—'}</div></div>
              <div><label>Téléphone</label><div>{selected.phone ?? '—'}</div></div>
              <div><label>Fonction</label><div>{selected.fonction ?? '—'}</div></div>
              <div><label>Statut du compte</label><div>{selected.accountStatus}</div></div>
              <div><label>Statut KYC</label><div><StatusPill status={selected.status} /></div></div>
              <div><label>Décision précédente</label><div>{selected.decidedAt ? formatDateTime(selected.decidedAt) : '—'}</div></div>
              <div><label>Motif conservé</label><div>{selected.decisionReason ?? '—'}</div></div>
            </div>

            <h3 style={{ margin: '16px 0 8px', fontSize: 13 }}>Justificatifs déposés</h3>
            {detailLoading ? <Spinner label="Chargement des pièces…" /> : null}
            {!detailLoading && (detail?.documents ?? []).length === 0 ? (
              <p className="adm-note">Aucun justificatif déposé par cet agent.</p>
            ) : null}
            {!detailLoading && (detail?.documents ?? []).length > 0 ? (
              <ul className="adm-docs">
                {(detail?.documents ?? []).map((doc) => (
                  <li key={doc.publicId}>
                    <span>{DOCUMENT_LABELS[doc.documentType] ?? doc.documentType}</span>
                    <span className="adm-pill adm-pill--neutral">{doc.status}</span>
                    <Button variant="secondary" className="btn--sm" onClick={() => setOpenDoc(doc)}>
                      <Eye size={14} />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}

            <div style={{ marginTop: 14 }}>
              <Input
                label="Motif / observation de la décision"
                value={reason}
                onChange={setReason}
                placeholder="Constat de vérification, pièces manquantes…"
              />
            </div>

            {requestingPieces ? (
              <div style={{ marginTop: 14 }}>
                <Input
                  label="Pièces complémentaires attendues *"
                  value={piecesInput}
                  onChange={setPiecesInput}
                  placeholder="Ex. : pièce d’identité recto/verso, justificatif de domicile…"
                />
                <div className="adm-form-actions">
                  <Button
                    disabled={busy || !piecesInput.trim()}
                    onClick={() => { setReason(piecesInput.trim()); void decide('awaiting_documents'); setRequestingPieces(false); }}
                  >
                    Envoyer la demande
                  </Button>
                  <Button variant="ghost" onClick={() => setRequestingPieces(false)}>Annuler</Button>
                </div>
              </div>
            ) : null}

            <div className="adm-form-actions">
              <Button variant="secondary" disabled={busy} onClick={() => { setRequestingPieces(true); setPiecesInput(reason); }}>
                Demander des pièces
              </Button>
              <Button variant="danger" disabled={busy || !reason.trim()} onClick={() => void decide('rejected')}>
                <ShieldX size={14} /> Rejeter
              </Button>
              <Button disabled={busy} onClick={() => void decide('approved')}>
                <CheckCircle2 size={14} /> Valider le dossier
              </Button>
              <Button variant="secondary" onClick={() => void downloadDossier(selected)}>
                <FileText size={14} /> Télécharger le dossier
              </Button>
              <Button variant="ghost" onClick={() => setSelected(null)}><X size={14} /> Fermer</Button>
            </div>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
