// Paramètres — configuration centralisée, journalisée côté serveur à chaque changement (R11).
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { settingsApi, auditApi } from '../../api/endpoints';
import { Alert, Button, Empty, Input, PageHeader, Spinner } from '../../components/ui';
import { formatDateTime } from '../../common/format';

interface Setting { key: string; value: string; description?: string }
interface AuditRow { id: number; action: string; createdAt: string; entityType?: string; details?: unknown }

export function SettingsPage() {
  const [items, setItems] = useState<Setting[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Setting | null>(null);
  const [value, setValue] = useState('');
  const [saveError, setSaveError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, a] = await Promise.all([
        settingsApi.list(),
        auditApi.list({ action: 'settings.update', pageSize: 10 }).catch(() => [] as AuditRow[]),
      ]);
      setItems(Array.isArray(s) ? s : []);
      const ar = Array.isArray(a) ? a : [];
      setAudit(ar);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Paramètres indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!editing) return;
    setSaveError('');
    try {
      await settingsApi.update(editing.key, value);
      setEditing(null);
      void load();
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Mise à jour refusée.');
    }
  };

  if (loading) return <Spinner label="Chargement des paramètres…" />;

  return (
    <>
      <PageHeader title="Paramètres métier" subtitle="Commission 5 %, seuil de double validation, délai de clôture 72 h… centralisés et journalisés (R11)." />
      {error ? <Alert kind="error">{error}</Alert> : null}
      {items.length === 0 ? <Empty>Aucun paramètre.</Empty> : (
        <ul className="kv-list settings-list">
          {items.map((s) => (
            <li key={s.key}>
              <span>
                <strong className="mono">{s.key}</strong>
                {s.description ? <em style={{ display: 'block', fontSize: '0.8rem', color: 'var(--c-text-muted)' }}>{s.description}</em> : null}
              </span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <code className="mono">{s.value}</code>
                <Button variant="secondary" onClick={() => { setEditing(s); setValue(s.value); setSaveError(''); }}>Modifier</Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <section className="card" style={{ background: '#f8fafc' }}>
          <h2>Modifier « {editing.key} »</h2>
          {saveError ? <Alert kind="error">{saveError}</Alert> : null}
          <Input label="Nouvelle valeur" value={value} onChange={setValue} required />
          <Button onClick={() => void save()} disabled={!value.trim()}>Enregistrer</Button>
          <Button variant="ghost" onClick={() => setEditing(null)}>Annuler</Button>
        </section>
      ) : null}

      <section className="card">
        <h2>Derniers changements (audit)</h2>
        {audit.length === 0 ? <Empty>Aucun changement enregistré.</Empty> : (
          <ul className="plain-list">
            {audit.map((a) => (
              <li key={a.id}>
                <strong>{a.action}</strong>
                <small>{formatDateTime(a.createdAt)} — {a.entityType ?? ''}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
