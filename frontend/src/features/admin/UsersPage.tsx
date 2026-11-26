// Comptes internes — création (users.manage), rôles multiples, suspension tracée avec motif.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { usersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Spinner, DataTable } from '../../components/ui';
import { formatDateTime } from '../../common/format';

interface InternalUser {
  publicId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone?: string | null;
  accountType: string;
  status: string;
  roles?: string[];
  createdAt?: string;
}

export function UsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<InternalUser[]>([]);
  const [roles, setRoles] = useState<{ code: string; label: string }[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [form, setForm] = useState({ email: '', firstName: '', lastName: '', phone: '', password: '', role: 'agent_call' });
  const [statusError, setStatusError] = useState('');
  const [suspending, setSuspending] = useState<InternalUser | null>(null);
  const [reason, setReason] = useState('');
  const [resetting, setResetting] = useState<InternalUser | null>(null);
  const [resetPwd, setResetPwd] = useState('');
  const [resetResult, setResetResult] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [u, r] = await Promise.all([
        usersApi.list({ pageSize: 100 }),
        usersApi.roles().catch(() => [] as { code: string; label: string }[]),
      ]);
      const list = Array.isArray(u) ? u : (u as { items: InternalUser[] }).items;
      setUsers(list);
      setRoles(Array.isArray(r) ? r : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    try {
      await usersApi.create({
        email: form.email.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        ...(form.phone ? { phone: form.phone.trim() } : {}),
        password: form.password,
        roles: [form.role],
      });
      setCreating(false);
      void load();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Création refusée.');
    }
  };

  const changeStatus = async (publicId: string, status: 'suspended' | 'active') => {
    if (!reason.trim()) {
      setStatusError('Un motif est requis pour suspendre ou réactiver un compte (R7).');
      return;
    }
    setStatusError('');
    try {
      if (status === 'suspended') await usersApi.suspend(publicId, reason);
      else await usersApi.activate(publicId, reason);
      setSuspending(null);
      setReason('');
      void load();
    } catch (err) {
      setStatusError(err instanceof ApiError ? err.message : 'Changement de statut refusé.');
    }
  };

  const nominate = async (user: InternalUser) => {
    if (!window.confirm(`Nommer ${user.firstName ?? ''} ${user.lastName ?? ''} administrateur principal ? Vous perdrez alors vos accès d'administration.`)) return;
    try {
      await usersApi.nominateAdmin(user.publicId);
      alert('Nomination effectuée. Vos accès administrateur sont retirés : déconnexion.');
      window.location.href = '/';
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Nomination refusée.');
    }
  };

  const submitReset = async () => {
    if (!resetting) return;
    setResetBusy(true);
    setResetResult('');
    try {
      const res = await usersApi.resetPassword(resetting.publicId, resetPwd.trim() || undefined);
      setResetResult(res.password);
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Réinitialisation refusée.');
    } finally {
      setResetBusy(false);
    }
  };

  if (loading) return <Spinner label="Chargement des comptes…" />;

  return (
    <>
      <PageHeader title="Comptes internes" subtitle="L'admin principal gère les comptes et rôles — sauf les opérations financières VALIDÉES (aucun contournement)." />
      <Button onClick={() => setCreating(true)}>+ Créer un compte interne</Button>
      {error ? <Alert kind="error">{error}</Alert> : null}
      {statusError ? <Alert kind="warning">{statusError}</Alert> : null}
      {users.length === 0 ? <Empty>Aucun compte à afficher.</Empty> : (
        <DataTable
          columns={[
            { key: 'name', header: 'Agent' },
            { key: 'email', header: 'E-mail' },
            { key: 'type', header: 'Type' },
            { key: 'status', header: 'Statut' },
            { key: 'created', header: 'Créé le' },
            { key: 'a', header: 'Actions' },
          ]}
          rows={users.map((u) => [
            `${u.firstName} ${u.lastName}`,
            <span className="mono">{u.email}</span>,
            u.accountType,
            <Badge status={u.status} />,
            u.createdAt ? formatDateTime(u.createdAt) : '—',
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Button variant="secondary" className="btn--sm" disabled={me?.publicId === u.publicId} onClick={() => void nominate(u)}>Nommer admin</Button>
              <Button variant="secondary" className="btn--sm" onClick={() => { setResetting(u); setResetPwd(''); setResetResult(''); }}>Mot de passe</Button>
              <Button variant="danger" className="btn--sm" disabled={me?.publicId === u.publicId} onClick={() => setSuspending(u)}>Statut</Button>
            </div>,
          ])}
        />
      )}
      <Modal open={creating} title="Nouveau compte interne" onClose={() => setCreating(false)}>
        {createError ? <Alert kind="error">{createError}</Alert> : null}
        <form onSubmit={create}>
          <Input label="Prénom" value={form.firstName} onChange={(v) => setForm({ ...form, firstName: v })} required />
          <Input label="Nom" value={form.lastName} onChange={(v) => setForm({ ...form, lastName: v })} required />
          <Input label="E-mail professionnel" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} required />
          <Input label="Téléphone (optionnel)" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} />
          <Input label="Mot de passe initial" type="password" value={form.password} onChange={(v) => setForm({ ...form, password: v })} required autoComplete="new-password" />
          {/* Rôles par code : l'ordre des permissions reste défini par les rôles, pas par ce formulaire. */}
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            className="field"
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--c-border)' }}
          >
            {(roles.length ? roles : [
              { code: 'agent_call', label: 'Agent centre d\u2019appels' },
              { code: 'agent_kyc', label: 'Agent KYC' },
              { code: 'agent_finance', label: 'Agent financier / caissier' },
              { code: 'finance_validator', label: 'Responsable financier (2e valideur)' },
              { code: 'accountant', label: 'Comptable' },
              { code: 'ops_manager', label: 'Responsable opérations' },
              { code: 'supervisor_call', label: 'Superviseur call' },
              { code: 'admin_it', label: 'Admin informatique' },
              { code: 'direction', label: 'Direction' },
              { code: 'auditor', label: 'Auditeur' },
            ]).map((r) => (
              <option key={r.code} value={r.code}>{r.label ?? r.code}</option>
            ))}
          </select>
          <p className="card-note">Le type « client tiers » reste inactif jusqu'à clarification des règles (§4.4) — jamais attribué ici.</p>
          <Button type="submit" disabled={!form.email || !form.password}>Créer</Button>
        </form>
      </Modal>
      <Modal open={suspending !== null} title={`Statut du compte ${suspending?.email ?? ''}`} onClose={() => setSuspending(null)}>
        <Input label="Motif (tracé dans l'audit)" value={reason} onChange={setReason} required />
        <Button variant="danger" onClick={() => suspending && void changeStatus(suspending.publicId, 'suspended')}>Suspendre</Button>
        <span style={{ width: 8, display: 'inline-block' }} />
        <Button onClick={() => suspending && void changeStatus(suspending.publicId, 'active')}>Réactiver</Button>
      </Modal>
      <Modal open={resetting !== null} title={`Mot de passe — ${resetting?.email ?? ''}`} onClose={() => setResetting(null)}>
        <Input label="Nouveau mot de passe (optionnel — généré par défaut)" type="password" value={resetPwd} onChange={setResetPwd} />
        <Button onClick={() => void submitReset()} disabled={resetBusy}>{resetBusy ? 'En cours…' : 'Attribuer'}</Button>
        {resetResult ? (
          <p className="card-note">Mot de passe attribué : <strong className="mono">{resetResult}</strong> (à transmettre à l'utilisateur).</p>
        ) : null}
      </Modal>
    </>
  );
}
