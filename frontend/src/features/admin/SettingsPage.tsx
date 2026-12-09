// Paramètres métier — organisation par sections et sous-fonctionnalités.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/client';
import { settingsApi, auditApi } from '../../api/endpoints';
import { Alert, Button, Empty, Input, Modal, PageHeader, Spinner } from '../../components/ui';
import { formatDateTime } from '../../common/format';
import { Settings as SettingsIcon } from 'lucide-react';
import './settings.css';

interface Setting { key: string; value: string; description?: string }
interface AuditRow { id: number; action: string; createdAt: string; entityType?: string; details?: unknown }

function sectionOf(key: string): string {
  const seg = key.split(/[._-]/)[0];
  const map: Record<string, string> = {
    commission: 'Commissions et tarifs',
    payment: 'Paiements',
    mission: 'Missions',
    kyc: 'Identification (KYC)',
    notification: 'Notifications',
    security: 'Sécurité',
    general: 'Général',
    app: 'Application',
  };
  return map[seg.toLowerCase()] ?? (seg.charAt(0).toUpperCase() + seg.slice(1));
}

/** Libellés compréhensibles : aucune clé technique affichée à l'administrateur. */
const SETTING_LABELS: Record<string, string> = {
  'company.name': "Nom de l'entreprise",
  'company.email': 'E-mail de contact',
  'company.phone': 'Téléphone de contact',
  'company.address': 'Adresse',
  'company.currency': 'Devise',
  'company.timezone': 'Fuseau horaire',
  'company.locale': 'Langue',
  'commission_rate_pct': 'Taux de commission par défaut',
  'dual_validation_threshold': 'Seuil de double validation',
  'deposit_required_pct': "Pourcentage d'acompte par défaut",
  'closure_delay_hours': 'Délai avant clôture automatique',
  'payment.methods.enabled': 'Moyens de paiement activés',
  'notification.channels': 'Canaux de notification configurés',
  'otp.expiry_minutes': 'Durée de validité des codes de vérification',
  'kyc.provider_documents': 'Pièces exigées — prestataire',
  'kyc.company_documents': 'Pièces exigées — entreprise',
  'receipt.footer': 'Mention sur les reçus',
  'provider.eligibility.require_kyc': 'Identification validée avant affectation',
};

const DOCUMENT_LABELS: Record<string, string> = {
  identity_document: "Pièce d'identité",
  photo: 'Photo',
  professional_info: 'Informations professionnelles',
  rccm: 'RCCM',
  niu: 'NIU',
  company_proof: "Justificatif d'entreprise",
};

const METHOD_LABELS: Record<string, string> = {
  mtn_momo: 'MTN Mobile Money',
  airtel_money: 'Airtel Money',
  bank_transfer: 'Virement bancaire',
  cash: 'Espèces',
};

const CHANNEL_LABELS: Record<string, string> = {
  otp: 'Codes de vérification',
  email: 'E-mail',
  sms: 'SMS',
  in_app: 'Notifications dans l’application',
};

function formatValue(setting: Setting): string {
  const raw = setting.value;
  if (!raw) return '—';
  if (raw === 'true') return 'Oui';
  if (raw === 'false') return 'Non';
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .map((value) => DOCUMENT_LABELS[String(value)] ?? METHOD_LABELS[String(value)] ?? String(value))
        .join(', ');
    }
    if (parsed && typeof parsed === 'object') {
      const entries = Object.entries(parsed as Record<string, unknown>);
      return entries
        .map(([key, value]) => {
          const label = CHANNEL_LABELS[key] ?? key;
          if (value === 'log') return `${label} : journal local`;
          if (value === true) return `${label} : actif`;
          if (value === false) return `${label} : inactif`;
          return `${label} : ${String(value)}`;
        })
        .join(' · ');
    }
  } catch {
    // valeur texte : affichée telle quelle
  }
  if (setting.key === 'commission_rate_pct' || setting.key === 'deposit_required_pct') return `${raw} %`;
  if (setting.key === 'dual_validation_threshold') return `${Number(raw).toLocaleString('fr-FR')} FCFA`;
  if (setting.key === 'closure_delay_hours') return `${raw} heures`;
  if (setting.key === 'otp.expiry_minutes') return `${raw} minutes`;
  return raw;
}

export function SettingsPage() {
  const [items, setItems] = useState<Setting[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Setting | null>(null);
  const [value, setValue] = useState('');
  const [saveError, setSaveError] = useState('');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, a] = await Promise.all([
        settingsApi.list(),
        auditApi.list({ action: 'settings.update', pageSize: 10 }).catch(() => [] as AuditRow[]),
      ]);
      setItems(Array.isArray(s) ? s : []);
      const ar = Array.isArray(a) ? a : (a as { items?: AuditRow[] }).items ?? [];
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((s) => s.key.toLowerCase().includes(q) || (s.description ?? '').toLowerCase().includes(q) || s.value.toLowerCase().includes(q));
  }, [items, search]);

  const grouped = useMemo(() => {
    const g: Record<string, Setting[]> = {};
    for (const s of filtered) {
      const sec = sectionOf(s.key);
      (g[sec] ??= []).push(s);
    }
    return g;
  }, [filtered]);

  if (loading) return <Spinner label="Chargement des paramètres…" />;

  return (
    <>
      <PageHeader title="Gestion des paramètres métier" subtitle="Paramètres de fonctionnement centralisés, journalisés à chaque modification.">
        <SettingsIcon size={18} />
      </PageHeader>
      {error ? <Alert kind="error">{error}</Alert> : null}

      <section className="card" style={{ marginBottom: 16 }}>
        <Input label="Rechercher un paramètre" value={search} onChange={setSearch} placeholder="clé, description, valeur…" />
      </section>

      {Object.keys(grouped).length === 0 ? <Empty>Aucun paramètre.</Empty> : null}

      {Object.entries(grouped).map(([section, list]) => (
        <section key={section} className="card" style={{ marginBottom: 16 }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SettingsIcon size={16} /> {section}
          </h2>
          <ul className="kv-list settings-list">
            {list.map((s) => (
              <li key={s.key}>
                <span className="settings-item__label">
                  <strong>{SETTING_LABELS[s.key] ?? sectionOf(s.key)}</strong>
                  {s.description ? <em>{s.description}</em> : null}
                </span>
                <span className="settings-item__value">
                  <span>{formatValue(s)}</span>
                  <Button variant="secondary" onClick={() => { setEditing(s); setValue(s.value); setSaveError(''); }}>Modifier</Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {editing ? (
        <Modal open={true} title={`Modifier — ${SETTING_LABELS[editing.key] ?? sectionOf(editing.key)}`} onClose={() => setEditing(null)}>
          {saveError ? <Alert kind="error">{saveError}</Alert> : null}
          <Input label="Nouvelle valeur" value={value} onChange={setValue} required />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <Button onClick={() => void save()} disabled={!value.trim()}>Enregistrer</Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>Annuler</Button>
          </div>
        </Modal>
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
