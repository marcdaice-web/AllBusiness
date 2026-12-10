// Historiques d'activités — filtres jour/mois, export PDF, vidage et suppression.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/client';
import { auditApi, type AuditItem, exportsApi } from '../../api/endpoints';
import { Alert, Badge, Button, Empty, Modal, PageHeader, Select, Spinner } from '../../components/ui';
import { formatDateTime } from '../../common/format';
import { Download, Trash2 } from 'lucide-react';
import '../operations/operations.css';
import './audit.css';

const MONTHS = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

const DAYS = Array.from({ length: 31 }, (_, i) => ({
  value: String(i + 1),
  label: String(i + 1),
}));

const MONTH_OPTIONS = MONTHS.map((label, i) => ({ value: String(i + 1), label }));

/** Traduction des codes techniques d'audit en libellés français lisibles. */
const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Connexion',
  'auth.logout': 'Déconnexion',
  'auth.access': 'Accès à la plateforme',
  'auth.register': 'Inscription',
  'auth.otp_verified': 'Code de vérification validé',
  'auth.password_changed': 'Changement de mot de passe',
  'auth.password_reset': 'Réinitialisation du mot de passe',
  'request.created': "Création d'une demande",
  'request.assigned': "Affectation d'une demande",
  'request.status_changed': "Changement de statut d'une demande",
  'request.denied': "Accès refusé à une demande",
  'request.attachment_added': "Ajout d'une pièce jointe à une demande",
  'request.history_line_deleted': "Suppression d'une ligne d'historique de demande",
  'request.history_cleared': "Suppression de l'historique d'une demande",
  'mission.created': "Création d'une mission",
  'mission.order_sent': "Envoi d'un ordre de mission",
  'mission.accepted': "Acceptation d'une mission",
  'mission.declined': "Refus d'une mission",
  'mission.started': "Démarrage d'une mission",
  'mission.ended': 'Fin de mission signalée',
  'mission.confirmed': "Confirmation d'exécution",
  'mission.closed': "Clôture d'une mission",
  'mission.evidence_added': "Ajout d'une preuve d'exécution",
  'mission.template_updated': "Mise à jour du modèle d'ordre de mission",
  'payment.registered': "Enregistrement d'un paiement",
  'payment.confirmed': "Confirmation d'un paiement",
  'payment.validated': "Validation d'un paiement",
  'payment.rejected': "Rejet d'un paiement",
  'payment.failed': "Échec d'un paiement",
  'payout.prepared': "Préparation d'un reversement",
  'payout.validated': "Validation d'un reversement",
  'payout.paid': "Paiement d'un reversement",
  'receipt.cancelled': "Annulation d'un reçu",
  'kyc.submitted': "Dépôt d'un dossier KYC",
  'kyc.decision': "Décision sur un dossier KYC",
  'kyc.document_viewed': "Consultation d'une pièce KYC",
  'provider.profile_updated': 'Mise à jour du profil prestataire',
  'product.created': "Dépôt d'une publication produit",
  'product.updated': "Modification d'une publication produit",
  'product.deleted': "Suppression d'une publication produit",
  'product.reviewed': "Décision sur une publication produit",
  'product.sale_recorded': "Enregistrement d'une vente produit",
  'ad.created': "Création d'une annonce publicitaire",
  'ad.paid': "Paiement d'une annonce publicitaire",
  'ad.reviewed': "Décision sur une annonce publicitaire",
  'ad.access_requested': "Demande d'accès publicitaire",
  'ad.access_reviewed': "Décision sur une demande d'accès publicitaire",
  'ticket.created': "Ouverture d'une réclamation",
  'ticket.updated': "Traitement d'une réclamation",
  'conversation.created': "Ouverture d'une conversation",
  'message.posted': 'Envoi d’un message',
  'message.edited': 'Modification d’un message',
  'settings.updated': "Modification d'un paramètre",
  'users.create_internal': "Création d'un compte interne",
  'users.roles_assigned': 'Attribution de rôles',
  'users.admin_nominated': "Transmission du rôle administrateur",
  'users.suspended': "Suspension d'un compte",
  'users.reactivated': "Réactivation d'un compte",
  'users.deleted': "Suppression d'un compte",
  'users.profile_updated': "Mise à jour d'un profil",
  'users.avatar_updated': "Mise à jour d'une photo de profil",
  'users.avatar_removed': "Suppression d'une photo de profil",
  'users.email_change_requested': "Demande de changement d'adresse e-mail",
  'users.email_changed': "Changement d'adresse e-mail",
  'finance.transfer_prepared': "Préparation d'un transfert de trésorerie",
  'finance.transfer_validated': "Validation d'un transfert de trésorerie",
  'finance.transfer_executed': "Exécution d'un transfert de trésorerie",
  'finance.reconciled': 'Rapprochement de trésorerie',
  'catalog.create': "Création d'un secteur",
  'catalog.update': "Modification d'un secteur",
  'catalog.delete': "Suppression d'un secteur",
};

const ENTITY_LABELS: Record<string, string> = {
  user: 'Utilisateur',
  'user.profile': 'Profil utilisateur',
  users: 'Utilisateurs',
  session: 'Session',
  route: 'Service',
  request: 'Demande',
  mission: 'Mission',
  payment: 'Paiement',
  payout: 'Reversement',
  receipt: 'Reçu',
  kyc: 'Dossier KYC',
  provider: 'Prestataire',
  product: 'Publication produit',
  ad: 'Annonce publicitaire',
  ticket: 'Réclamation',
  conversation: 'Conversation',
  message: 'Message',
  settings: 'Paramètre',
  service_category: 'Secteur',
  finance: 'Trésorerie',
};

const RESULT_LABELS: Record<string, string> = {
  success: 'Succès',
  denied: 'Refusé',
  error: 'Erreur',
};

function humanize(value: string) {
  const text = value.replace(/[._-]+/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : value;
}

function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? humanize(action);
}

function entityLabel(entityType?: string) {
  if (!entityType) return '—';
  return ENTITY_LABELS[entityType] ?? humanize(entityType);
}

function auditTone(action: string): string {
  if (action.includes('reject') || action.includes('fail') || action.includes('cancel') || action.includes('denied')) return 'danger';
  if (action.includes('update') || action.includes('decision') || action.includes('validate')) return 'warning';
  return 'neutral';
}

const pad = (n: number) => String(n).padStart(2, '0');

interface AuditRow extends AuditItem {
  result?: string;
  created_at?: string;
  actor_public_id?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
}

export function AuditPage() {
  const [items, setItems] = useState<AuditRow[]>([]);
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const range = useMemo(() => {
    if (!day && !month) return { from: undefined, to: undefined };
    const now = new Date();
    const year = now.getFullYear();
    const m = month ? Number(month) : now.getMonth() + 1;
    const lastDay = new Date(year, m, 0).getDate();
    const d = day ? Math.min(Number(day), lastDay) : null;
    const from = `${year}-${pad(m)}-${pad(d ?? 1)}`;
    const to = `${year}-${pad(m)}-${pad(d ?? lastDay)}`;
    return { from, to };
  }, [day, month]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Toutes les pages sont chargées : le compteur affiché reste exact (jamais
      // bloqué à la taille de page par défaut de 50).
      const pageSize = 100;
      const all: AuditRow[] = [];
      for (let page = 1; page <= 50; page += 1) {
        const res = await auditApi.list({
          ...(range.from ? { from: range.from } : {}),
          ...(range.to ? { to: range.to } : {}),
          page,
          pageSize,
        });
        const list = (Array.isArray(res) ? res : (res as { items: AuditRow[] }).items ?? []) as AuditRow[];
        all.push(...list);
        if (list.length < pageSize) break;
      }
      // L'API renvoie les colonnes SQL brutes : on les normalise pour l'affichage.
      setItems(all.map((a) => ({
        ...a,
        createdAt: a.createdAt ?? a.created_at ?? '',
        actorPublicId: a.actorPublicId ?? a.actor_public_id ?? null,
        entityType: a.entityType ?? a.entity_type ?? undefined,
        entityPublicId: a.entityPublicId ?? a.entity_id ?? undefined,
      })));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Journal indisponible.');
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to]);

  useEffect(() => { void load(); }, [load]);

  const removeOne = async (id: number) => {
    setError('');
    try {
      await auditApi.remove(id);
      setItems((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    }
  };

  const clearAll = async () => {
    setClearing(true);
    setError('');
    try {
      await auditApi.clear({ from: range.from, to: range.to });
      setItems([]);
      setClearOpen(false);
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Vidage impossible.');
    } finally {
      setClearing(false);
    }
  };

  const exportPdf = async () => {
    setError('');
    try {
      await exportsApi.auditPdf({ from: range.from, to: range.to });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Export PDF impossible.');
    }
  };

  return (
    <>
      <PageHeader title="Historiques d'activités" subtitle="Consultation et gestion du journal d'activités de la plateforme.">
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="secondary" onClick={() => void exportPdf()}>
            <Download size={15} /> Exporter en PDF
          </Button>
          <button type="button" className="operations-trash" onClick={() => setClearOpen(true)} title="Vider l'historique" aria-label="Vider l'historique">
            <Trash2 size={17} />
          </button>
        </div>
      </PageHeader>
      {error ? <Alert kind="error">{error}</Alert> : null}

      <section className="card audit-filters">
        <div className="audit-filters__fields">
          <Select label="Jour" value={day} onChange={setDay} options={DAYS} allowEmpty emptyLabel="Tous les jours" />
          <Select label="Mois" value={month} onChange={setMonth} options={MONTH_OPTIONS} allowEmpty emptyLabel="Tous les mois" />
        </div>
        <span className="card-note audit-filters__count">{items.length} entrée(s) affichée(s)</span>
      </section>

      {loading ? <Spinner label="Chargement du journal…" /> : null}

      {!loading && items.length === 0 ? <Empty>Aucune entrée pour ces filtres.</Empty> : null}

      {!loading && items.length > 0 ? (
        <div className="table-wrap audit-table-wrap">
          <table className="data-table audit-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Acteur</th>
                <th>Action</th>
                <th>Ressource</th>
                <th>Référence</th>
                <th>Résultat</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td>{a.createdAt ? formatDateTime(a.createdAt) : '—'}</td>
                  <td>{a.actorPublicId ? 'Administrateur' : 'Système'}</td>
                  <td><Badge status={auditTone(a.action)} label={actionLabel(a.action)} /></td>
                  <td>{entityLabel(a.entityType)}</td>
                  <td className="mono">{a.entityPublicId ?? '—'}</td>
                  <td>{RESULT_LABELS[a.result ?? 'success'] ?? 'Succès'}</td>
                  <td>
                    <button type="button" className="operations-delete" onClick={() => void removeOne(a.id)} title="Supprimer cette entrée" aria-label="Supprimer cette entrée">
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Modal open={clearOpen} title="Vider l'historique" onClose={() => setClearOpen(false)}>
        <p>Supprimer définitivement les {items.length} entrées actuellement affichées du journal ?</p>
        <p className="card-note">Les filtres Jour et Mois sont respectés : les autres entrées sont conservées.</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 12 }}>
          <Button variant="secondary" onClick={() => setClearOpen(false)}>Annuler</Button>
          <Button variant="danger" onClick={() => void clearAll()} disabled={clearing}>{clearing ? 'Suppression…' : 'Confirmer'}</Button>
        </div>
      </Modal>
    </>
  );
}
