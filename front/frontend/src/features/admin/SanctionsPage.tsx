// Gestion des sanctions — avertissements et sanctions pour tous les comptes
// (clients, prestataires, vendeurs et comptes internes). Badges sans numérotation
// de position, motif et message conservés, notification de l'utilisateur,
// prononcé, levée justifiée, transmission au responsable des opérations.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Gavel, MessageSquareWarning, Send, ShieldOff, XCircle } from 'lucide-react';
import { ApiError } from '../../api/client';
import { adminApi, usersApi, type AdminUser, type SanctionItem, type SanctionStatus } from '../../api/endpoints';
import { Alert, Button, Empty, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../../components/ui';
import { formatDateTime } from '../../common/format';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import './admin-space.css';

const STATUS_META: Record<SanctionStatus, { label: string; className: string }> = {
  pending: { label: 'En attente', className: 'adm-pill--warn' },
  active: { label: 'Active', className: 'adm-pill--info' },
  permanent: { label: 'Définitive', className: 'adm-pill--danger' },
  lifted: { label: 'Levée', className: 'adm-pill--ok' },
};

const TYPE_LABEL: Record<string, string> = {
  warning: 'Avertissement',
  suspension: 'Suspension temporaire',
  permanent: 'Exclusion définitive',
};

const ACCOUNT_LABEL: Record<string, string> = {
  individual: 'Client particulier',
  company: 'Client entreprise',
  provider: 'Prestataire',
  vendeur: 'Vendeur',
  internal: 'Compte interne',
};

function StatusPill({ status }: { status: SanctionStatus }) {
  const meta = STATUS_META[status] ?? { label: status, className: 'adm-pill--neutral' };
  return <span className={`adm-pill ${meta.className}`}>{meta.label}</span>;
}

function userLabel(user: AdminUser): string {
  const name = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.businessName || user.email || user.publicId;
  return `${name} — ${ACCOUNT_LABEL[user.accountType] ?? user.accountType}${user.email ? ` · ${user.email}` : ''}`;
}

export function SanctionsPage() {
  const [rows, setRows] = useState<SanctionItem[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<'' | SanctionStatus>('');

  const [mode, setMode] = useState<'warning' | 'sanction' | null>(null);
  const [accountCategory, setAccountCategory] = useState<'individual' | 'company' | 'provider' | 'vendeur'>('individual');
  const [accountSearchInput, setAccountSearchInput] = useState('');
  const [accountSearch, setAccountSearch] = useState('');
  const [form, setForm] = useState({
    userPublicId: '',
    sanctionType: 'suspension',
    reason: '',
    contactMessage: '',
    conditions: '',
    durationDays: '30',
    notifyUser: true,
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [detail, setDetail] = useState<SanctionItem | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [busy, setBusy] = useState(false);

  useAutoDismiss(notice, setNotice);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, allUsers] = await Promise.all([
        adminApi.sanctions(),
        usersApi.list({ scope: 'all', page: 1, pageSize: 100 }),
      ]);
      setRows(list);
      const userList = Array.isArray(allUsers) ? allUsers : allUsers.items ?? [];
      setUsers(userList.filter((u) => !(u.roles ?? []).includes('admin')));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Les sanctions sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => ({
    pending: rows.filter((r) => r.status === 'pending').length,
    active: rows.filter((r) => r.status === 'active').length,
    permanent: rows.filter((r) => r.status === 'permanent').length,
    lifted: rows.filter((r) => r.status === 'lifted').length,
  }), [rows]);

  const filtered = useMemo(
    () => rows.filter((r) => !filter || r.status === filter),
    [rows, filter],
  );

  const categoryUsers = useMemo(
    () => users.filter((u) => u.accountType === accountCategory),
    [users, accountCategory],
  );
  const searchedAccountUsers = useMemo(() => {
    const needle = accountSearch.trim().toLowerCase();
    if (!needle) return categoryUsers;
    return categoryUsers.filter((u) =>
      `${u.firstName ?? ''} ${u.lastName ?? ''} ${u.email ?? ''} ${u.businessName ?? ''}`.toLowerCase().includes(needle),
    );
  }, [categoryUsers, accountSearch]);

  const openModal = (next: 'warning' | 'sanction') => {
    setMode(next);
    setAccountCategory('individual');
    setAccountSearchInput('');
    setAccountSearch('');
    setForm({
      userPublicId: '',
      sanctionType: next === 'warning' ? 'warning' : 'suspension',
      reason: '',
      contactMessage: '',
      conditions: '',
      durationDays: '30',
      notifyUser: true,
    });
    setFormError('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.userPublicId) { setFormError('Choisissez le compte concerné.'); return; }
    if (form.reason.trim().length < 5) { setFormError('Le motif doit contenir au moins 5 caractères.'); return; }
    if (mode === 'sanction' && form.sanctionType === 'suspension' && Number(form.durationDays) < 1) {
      setFormError('Indiquez une durée de suspension en jours.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const created = await adminApi.createSanction({
        userPublicId: form.userPublicId,
        sanctionType: form.sanctionType as 'warning' | 'suspension' | 'permanent',
        reason: form.reason.trim(),
        ...(form.contactMessage.trim() ? { contactMessage: form.contactMessage.trim() } : {}),
        ...(form.conditions.trim() ? { conditions: form.conditions.trim() } : {}),
        ...(form.sanctionType === 'suspension' ? { durationDays: Number(form.durationDays) } : {}),
        notifyUser: form.notifyUser,
      });
      if (mode === 'sanction' && created.status === 'pending') {
        await adminApi.decideSanction(
          created.publicId,
          form.sanctionType === 'permanent' ? 'permanent' : 'active',
          form.reason.trim(),
        );
      }
      setNotice(
        mode === 'warning'
          ? 'Avertissement envoyé et conservé dans le dossier.'
          : 'Sanction prononcée, notifiée et journalisée.',
      );
      setMode(null);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Opération refusée.');
    } finally {
      setSaving(false);
    }
  };

  const decide = async (sanction: SanctionItem, decision: 'active' | 'permanent') => {
    if (!window.confirm(
      decision === 'permanent'
        ? `Prononcer une sanction DÉFINITIVE contre ${sanction.targetName} ? Le compte sera suspendu.`
        : `Prononcer cette sanction contre ${sanction.targetName} ?`,
    )) return;
    setBusy(true);
    setError('');
    try {
      await adminApi.decideSanction(sanction.publicId, decision, decisionReason.trim() || undefined);
      setNotice('Sanction prononcée et journalisée.');
      setDetail(null);
      setDecisionReason('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Décision refusée.');
    } finally {
      setBusy(false);
    }
  };

  const lift = async (sanction: SanctionItem) => {
    const reason = window.prompt('Motif de la levée (conservé dans le dossier) :');
    if (reason === null) return;
    if (!reason.trim()) { setError('Un motif est requis pour lever une sanction.'); return; }
    setBusy(true);
    setError('');
    try {
      await adminApi.liftSanction(sanction.publicId, reason.trim());
      setNotice('Sanction levée — le compte est réactivé si aucune autre sanction ne subsiste.');
      setDetail(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Levée refusée.');
    } finally {
      setBusy(false);
    }
  };

  const forward = async (sanction: SanctionItem) => {
    const note = window.prompt('Note transmise au responsable des opérations (facultative) :') ?? '';
    setBusy(true);
    setError('');
    try {
      await adminApi.forwardSanction(sanction.publicId, note.trim() || undefined);
      setNotice('Dossier transmis au responsable des opérations.');
      setDetail(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Transmission refusée.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-page">
      <PageHeader
        title="Gestion des sanctions"
        subtitle="Avertissements, suspensions et exclusions pour les clients, prestataires et comptes internes."
      >
        <Button variant="secondary" onClick={() => openModal('warning')}>
          <MessageSquareWarning size={16} /> Donner un avertissement
        </Button>
        <Button onClick={() => openModal('sanction')}>
          <Gavel size={16} /> Prononcer une sanction
        </Button>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {notice ? <Alert kind="success">{notice}</Alert> : null}

      <div className="adm-stats" style={{ marginTop: 14, marginBottom: 14 }}>
        <button type="button" className={`adm-stat adm-stat--amber${filter === 'pending' ? ' is-active' : ''}`} onClick={() => setFilter(filter === 'pending' ? '' : 'pending')}>
          <span className="adm-stat__icon"><AlertTriangle size={18} /></span>
          <strong className="adm-stat__value">{counts.pending}</strong>
          <span className="adm-stat__label">En attente</span>
          <span className="adm-stat__foot">Dossiers à prononcer</span>
        </button>
        <button type="button" className={`adm-stat adm-stat--blue${filter === 'active' ? ' is-active' : ''}`} onClick={() => setFilter(filter === 'active' ? '' : 'active')}>
          <span className="adm-stat__icon"><Gavel size={18} /></span>
          <strong className="adm-stat__value">{counts.active}</strong>
          <span className="adm-stat__label">Actives</span>
          <span className="adm-stat__foot">Suspensions et avertissements</span>
        </button>
        <button type="button" className={`adm-stat adm-stat--red${filter === 'permanent' ? ' is-active' : ''}`} onClick={() => setFilter(filter === 'permanent' ? '' : 'permanent')}>
          <span className="adm-stat__icon"><ShieldOff size={18} /></span>
          <strong className="adm-stat__value">{counts.permanent}</strong>
          <span className="adm-stat__label">Définitives</span>
          <span className="adm-stat__foot">Exclusions prononcées</span>
        </button>
        <button type="button" className={`adm-stat adm-stat--green${filter === 'lifted' ? ' is-active' : ''}`} onClick={() => setFilter(filter === 'lifted' ? '' : 'lifted')}>
          <span className="adm-stat__icon"><CheckCircle2 size={18} /></span>
          <strong className="adm-stat__value">{counts.lifted}</strong>
          <span className="adm-stat__label">Levées</span>
          <span className="adm-stat__foot">Décisions clôturées</span>
        </button>
      </div>

      {loading ? <Spinner label="Chargement des dossiers de sanction…" /> : null}
      {!loading && filtered.length === 0 ? <Empty>Aucun dossier de sanction pour ce filtre.</Empty> : null}

      {!loading && filtered.length > 0 ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Compte visé</th>
                <th>Type</th>
                <th>Motif</th>
                <th>Statut</th>
                <th>Date</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.publicId}>
                  <td data-label="Référence" className="is-ref">{row.publicId}</td>
                  <td data-label="Compte visé">
                    <div className="is-strong">{row.targetName}</div>
                    <div className="is-muted">
                      {row.targetEmail ?? '—'}
                      {row.targetAccountType ? ` · ${ACCOUNT_LABEL[row.targetAccountType] ?? row.targetAccountType}` : ''}
                    </div>
                  </td>
                  <td data-label="Type">{TYPE_LABEL[row.sanctionType] ?? row.sanctionType}</td>
                  <td data-label="Motif" className="is-muted">
                    {row.reason.length > 80 ? `${row.reason.slice(0, 80)}…` : row.reason}
                  </td>
                  <td data-label="Statut"><StatusPill status={row.status} /></td>
                  <td data-label="Date" className="is-muted">
                    {formatDateTime(row.createdAt)}
                    {row.forwardedTo ? <div>Transmis aux opérations</div> : null}
                  </td>
                  <td data-label="Actions">
                    <div className="adm-table__actions">
                      <Button variant="secondary" className="btn--sm" onClick={() => { setDetail(row); setDecisionReason(''); }}>
                        Dossier
                      </Button>
                      {row.status === 'pending' ? (
                        <Button className="btn--sm" disabled={busy} onClick={() => void decide(row, 'active')}>
                          Prononcer
                        </Button>
                      ) : null}
                      {row.status === 'active' || row.status === 'permanent' ? (
                        <Button variant="danger" className="btn--sm" disabled={busy} onClick={() => void lift(row)}>
                          Lever
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Modal
        open={mode !== null}
        title={mode === 'warning' ? 'Donner un avertissement' : 'Prononcer une sanction'}
        onClose={() => setMode(null)}
      >
        {formError ? <Alert kind="error">{formError}</Alert> : null}
        <form onSubmit={submit}>
          <Select
            label="Catégorie de compte *"
            value={accountCategory}
            onChange={(v) => { setAccountCategory(v as typeof accountCategory); setForm({ ...form, userPublicId: '' }); }}
            options={[
              { value: 'individual', label: 'Client particulier' },
              { value: 'company', label: 'Client entreprise' },
              { value: 'provider', label: 'Prestataire' },
              { value: 'vendeur', label: 'Vendeur' },
            ]}
          />
          <Select
            label="Compte concerné *"
            value={form.userPublicId}
            onChange={(v) => setForm({ ...form, userPublicId: v })}
            options={searchedAccountUsers.map((u) => ({ value: u.publicId, label: userLabel(u) }))}
            allowEmpty
            emptyLabel="— Choisir un compte de la catégorie —"
          />
          <div className="adm-toolbar" style={{ padding: 10, marginTop: 4 }}>
            <div className="adm-toolbar__field" style={{ maxWidth: 'none', flex: '1 1 220px' }}>
              <Input
                label="Recherche (nom, prénom ou e-mail)"
                value={accountSearchInput}
                onChange={setAccountSearchInput}
                placeholder="Nom, prénom ou adresse e-mail…"
              />
            </div>
            <div className="adm-toolbar__actions" style={{ marginLeft: 0 }}>
              <Button type="button" onClick={() => setAccountSearch(accountSearchInput.trim())}>Rechercher</Button>
            </div>
          </div>
          {mode === 'sanction' ? (
            <div className="adm-form-grid">
              <Select
                label="Type de sanction"
                value={form.sanctionType}
                onChange={(v) => setForm({ ...form, sanctionType: v })}
                options={[
                  { value: 'suspension', label: 'Suspension temporaire' },
                  { value: 'permanent', label: 'Exclusion définitive' },
                ]}
              />
              {form.sanctionType === 'suspension' ? (
                <Input
                  label="Durée (jours)"
                  type="number"
                  value={form.durationDays}
                  onChange={(v) => setForm({ ...form, durationDays: v })}
                />
              ) : (
                <div />
              )}
            </div>
          ) : null}
          <Textarea
            label="Motif de la décision *"
            value={form.reason}
            onChange={(v) => setForm({ ...form, reason: v })}
            rows={3}
            placeholder="Faits constatés, référence du dossier, manquement…"
          />
          <Textarea
            label="Message adressé à l’utilisateur"
            value={form.contactMessage}
            onChange={(v) => setForm({ ...form, contactMessage: v })}
            rows={3}
            placeholder="Ce message apparaîtra dans ses notifications."
          />
          {mode === 'sanction' ? (
            <Textarea
              label="Conditions à respecter"
              value={form.conditions}
              onChange={(v) => setForm({ ...form, conditions: v })}
              rows={2}
              placeholder="Conditions de levée, obligations de régularisation…"
            />
          ) : null}
          <label className="adm-checkline">
            <input
              type="checkbox"
              checked={form.notifyUser}
              onChange={(e) => setForm({ ...form, notifyUser: e.target.checked })}
            />
            Notifier l’utilisateur concerné
          </label>
          <p className="adm-note">
            Chaque décision est conservée dans l’historique avec son auteur, son motif et sa date.
            {mode === 'warning' ? ' L’avertissement est actif immédiatement.' : ' La sanction prend effet après confirmation.'}
          </p>
          <div className="adm-form-actions">
            <Button type="submit" disabled={saving}>
              {saving ? 'Enregistrement…' : mode === 'warning' ? 'Envoyer l’avertissement' : 'Prononcer la sanction'}
            </Button>
            <Button variant="ghost" onClick={() => setMode(null)}>Annuler</Button>
          </div>
        </form>
      </Modal>

      <Modal open={detail !== null} title={`Dossier ${detail?.publicId ?? ''}`} onClose={() => setDetail(null)}>
        {detail ? (
          <>
            <div className="adm-detail-grid">
              <div><label>Compte visé</label><div>{detail.targetName}</div></div>
              <div><label>E-mail</label><div>{detail.targetEmail ?? '—'}</div></div>
              <div><label>Type de compte</label><div>{ACCOUNT_LABEL[detail.targetAccountType ?? ''] ?? detail.targetAccountType ?? '—'}</div></div>
              <div><label>Type</label><div>{TYPE_LABEL[detail.sanctionType] ?? detail.sanctionType}</div></div>
              <div><label>Statut</label><div><StatusPill status={detail.status} /></div></div>
              <div><label>Statut du compte</label><div>{detail.targetStatus ?? '—'}</div></div>
              <div><label>Ouvert le</label><div>{formatDateTime(detail.createdAt)}</div></div>
              <div><label>Prononcé le</label><div>{detail.decidedAt ? formatDateTime(detail.decidedAt) : '—'}</div></div>
              <div><label>Fin prévue</label><div>{detail.endsAt ? formatDateTime(detail.endsAt) : '—'}</div></div>
              <div><label>Levé le</label><div>{detail.liftedAt ? formatDateTime(detail.liftedAt) : '—'}</div></div>
            </div>
            <p style={{ marginTop: 12 }}><strong>Motif :</strong> {detail.reason}</p>
            {detail.contactMessage ? <p><strong>Message envoyé :</strong> {detail.contactMessage}</p> : null}
            {detail.conditionsText ? <p><strong>Conditions :</strong> {detail.conditionsText}</p> : null}
            {detail.decisionReason ? <p><strong>Décision :</strong> {detail.decisionReason}</p> : null}
            {detail.liftReason ? <p><strong>Motif de la levée :</strong> {detail.liftReason}</p> : null}
            {detail.forwardedTo ? (
              <p><strong>Transmission :</strong> responsable des opérations{detail.forwardedAt ? ` — ${formatDateTime(detail.forwardedAt)}` : ''}</p>
            ) : null}

            {detail.status === 'pending' ? (
              <div style={{ marginTop: 12 }}>
                <Input
                  label="Justification de la décision (facultative)"
                  value={decisionReason}
                  onChange={setDecisionReason}
                />
                <div className="adm-form-actions">
                  <Button disabled={busy} onClick={() => void decide(detail, 'active')}>
                    <Gavel size={14} /> Prononcer la sanction
                  </Button>
                  <Button variant="danger" disabled={busy} onClick={() => void decide(detail, 'permanent')}>
                    <XCircle size={14} /> Rendre définitive
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="adm-form-actions adm-danger-zone">
              {detail.status !== 'lifted' && !detail.forwardedTo ? (
                <Button variant="secondary" disabled={busy} onClick={() => void forward(detail)}>
                  <Send size={14} /> Transmettre aux opérations
                </Button>
              ) : null}
              {detail.status === 'active' || detail.status === 'permanent' ? (
                <Button variant="danger" disabled={busy} onClick={() => void lift(detail)}>
                  Lever la sanction
                </Button>
              ) : null}
              <Button variant="ghost" onClick={() => setDetail(null)}>Fermer</Button>
            </div>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
