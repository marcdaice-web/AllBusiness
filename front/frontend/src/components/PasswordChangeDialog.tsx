// Changement de mot de passe — boîte de dialogue partagée par les profils.
// Trois champs : mot de passe actuel, nouveau, confirmation. La force minimale
// (10 caractères, une majuscule, un chiffre) est vérifiée avant l'envoi.
// Chaque champ peut être affiché/masqué via un bouton en forme d'icône.
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { ApiError } from '../api/client';
import { authApi } from '../api/endpoints';
import { Alert, Button, Modal } from './ui';

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  visible,
  onToggle,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  visible: boolean;
  onToggle: () => void;
}) {
  const id = `field-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label} *</label>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          required
          autoComplete={autoComplete}
          onChange={(event) => onChange(event.target.value)}
          style={{ width: '100%', paddingRight: 44 }}
        />
        <button
          type="button"
          onClick={onToggle}
          aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          title={visible ? 'Masquer' : 'Afficher'}
          style={{
            position: 'absolute',
            right: 8,
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'grid',
            placeItems: 'center',
            width: 30,
            height: 30,
            padding: 0,
            border: 0,
            borderRadius: 8,
            background: 'transparent',
            color: 'var(--c-text-muted)',
            cursor: 'pointer',
          }}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  );
}

export function PasswordChangeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [visible, setVisible] = useState({ current: false, next: false, confirm: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const close = () => {
    setForm({ current: '', next: '', confirm: '' });
    setVisible({ current: false, next: false, confirm: false });
    setError('');
    setInfo('');
    onClose();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setInfo('');
    if (form.next !== form.confirm) {
      setError('La confirmation ne correspond pas au nouveau mot de passe.');
      return;
    }
    if (!/[A-Z]/.test(form.next) || !/[0-9]/.test(form.next) || form.next.length < 10) {
      setError('10 caractères minimum, avec au moins une majuscule et un chiffre.');
      return;
    }
    setBusy(true);
    try {
      await authApi.changePassword(form.current, form.next);
      setForm({ current: '', next: '', confirm: '' });
      setInfo('Mot de passe modifié.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Changement de mot de passe refusé.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="Changer le mot de passe" onClose={close}>
      <p style={{ marginTop: 0, fontSize: 12.5, color: 'var(--c-text-muted)' }}>
        Votre session actuelle reste active après la modification.
      </p>
      {info ? <Alert kind="success">{info}</Alert> : null}
      {error ? <Alert kind="error">{error}</Alert> : null}
      <form onSubmit={submit}>
        <PasswordField
          label="Mot de passe actuel"
          autoComplete="current-password"
          value={form.current}
          onChange={(v) => setForm({ ...form, current: v })}
          visible={visible.current}
          onToggle={() => setVisible({ ...visible, current: !visible.current })}
        />
        <div className="row-form">
          <PasswordField
            label="Nouveau mot de passe"
            autoComplete="new-password"
            value={form.next}
            onChange={(v) => setForm({ ...form, next: v })}
            visible={visible.next}
            onToggle={() => setVisible({ ...visible, next: !visible.next })}
          />
          <PasswordField
            label="Confirmation"
            autoComplete="new-password"
            value={form.confirm}
            onChange={(v) => setForm({ ...form, confirm: v })}
            visible={visible.confirm}
            onToggle={() => setVisible({ ...visible, confirm: !visible.confirm })}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
          <Button type="button" variant="secondary" onClick={close}>Fermer</Button>
          <Button type="submit" disabled={busy || !form.current || !form.next || !form.confirm}>
            {busy ? 'Modification...' : 'Modifier le mot de passe'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
