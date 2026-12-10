// Supervision des cinq scénarios de démonstration ALL BUSINESS (08/11/2026).
// Les étapes ne sont PAS stockées : elles sont recalculées à chaque appel depuis
// les demandes, missions, messages, paiements, commissions, reversements et
// publications réels. L'administrateur principal voit donc l'état exact des
// opérations, y compris celles réalisées entre-temps par les autres acteurs.
import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { ok } from '../../common/http.js';
import { queryOne } from '../../config/database.js';

export const simulationsRouter = Router();
simulationsRouter.use(authenticate);

type Step = { label: string; detail: string; done: boolean };
type RecordLink = { label: string; value: string; status?: string | null; href?: string };

const DONE_MISSION = ['completed', 'closed'];

/** État d'une demande + agent + nombre d'échanges de la conversation liée. */
async function requestState(publicId: string) {
  const request = await queryOne<{
    public_id: string;
    reference: string;
    title: string;
    status: string;
    budget_fcfa: number | null;
    assigned_agent_id: number | null;
    agent_name: string | null;
    client_name: string | null;
    created_at: string;
  }>(
    `SELECT r.public_id, r.reference, r.title, r.status, r.budget_fcfa, r.assigned_agent_id,
            TRIM(CONCAT(a.first_name, ' ', a.last_name)) AS agent_name,
            TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS client_name,
            r.created_at
     FROM service_requests r
     JOIN users u ON u.id = r.client_user_id
     LEFT JOIN users a ON a.id = r.assigned_agent_id
     WHERE r.public_id = ?`,
    [publicId],
  );
  const messageRow = request
    ? await queryOne<{ n: number }>(
        `SELECT COUNT(*) AS n FROM messages msg
         JOIN conversations c ON c.id = msg.conversation_id
         WHERE c.request_id = (SELECT id FROM service_requests WHERE public_id = ?)`,
        [publicId],
      )
    : null;
  const archives = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM conversations c
     WHERE c.request_id = (SELECT id FROM service_requests WHERE public_id = ?)`,
    [publicId],
  );
  return {
    request,
    messages: Number(messageRow?.n ?? 0),
    conversations: Number(archives?.n ?? 0),
  };
}

async function missionState(publicId: string) {
  return queryOne<{
    public_id: string;
    title: string;
    status: string;
    amount: number;
    deposit_amount: number;
    commission_rate_bp: number;
    client_name: string | null;
    provider_name: string | null;
    created_at: string;
    completed_at: string | null;
  }>(
    `SELECT m.public_id, m.title, m.status, m.amount, m.deposit_amount, m.commission_rate_bp,
            TRIM(CONCAT(c.first_name, ' ', c.last_name)) AS client_name,
            COALESCE(p.business_name, TRIM(CONCAT(p.first_name, ' ', p.last_name))) AS provider_name,
            m.created_at, m.completed_at
     FROM missions m
     JOIN users c ON c.id = m.client_user_id
     LEFT JOIN users p ON p.id = m.provider_user_id
     WHERE m.public_id = ?`,
    [publicId],
  );
}

async function scenarioOne() {
  const state = await requestState('REQ-SIM-001');
  const r = state.request;
  const status = r?.status ?? 'introuvable';
  const steps: Step[] = [
    {
      label: 'Demande soumise par le client particulier',
      detail: r ? `${r.reference} — ${r.title}` : 'Aucune demande trouvée pour REQ-SIM-001',
      done: Boolean(r),
    },
    {
      label: 'Demande reçue et qualifiée par l’agent',
      detail: r?.agent_name ? `Affectée à ${r.agent_name} (agent@allbusiness)` : 'En attente d’affectation',
      done: Boolean(r?.assigned_agent_id),
    },
    {
      label: 'Échange client ↔ agent dans le dossier',
      detail: `${state.messages} message(s), ${state.conversations} conversation(s) liée(s)`,
      done: state.messages >= 2,
    },
    {
      label: 'Statut et retour visibles dans l’espace client',
      detail: r ? `Statut actuel : ${status}` : '—',
      done: Boolean(r) && status !== 'submitted',
    },
  ];
  return {
    key: 'client-particulier',
    number: 1,
    title: 'Client particulier — demande et prise en charge',
    objective: 'Une demande réelle est visible chez le client et chez l’agent, qui la traite et échange avec lui.',
    actor: { label: 'Client particulier', email: 'client@allbusiness', password: 'allbusiness', role: 'client' },
    steps,
    records: r
      ? [
          { label: 'Demande', value: r.reference, status, href: `/demandes/${r.public_id}` },
          { label: 'Budget', value: `${Number(r.budget_fcfa ?? 0).toLocaleString('fr-FR')} FCFA` },
          { label: 'Agent en charge', value: r.agent_name ?? 'Non affecté' },
        ]
      : [],
    amounts: null,
  };
}

async function scenarioTwo() {
  const state = await requestState('REQ-SIM-002');
  const r = state.request;
  const steps: Step[] = [
    {
      label: 'Demande déposée au nom de l’entreprise',
      detail: r ? `${r.reference} — ${r.title}` : 'Aucune demande trouvée pour REQ-SIM-002',
      done: Boolean(r),
    },
    {
      label: 'Demande étudiée et affectée',
      detail: r?.agent_name ? `Dossier suivi par ${r.agent_name}` : 'En attente d’affectation',
      done: Boolean(r?.assigned_agent_id),
    },
    {
      label: 'Retour et devis transmis à l’entreprise',
      detail: `${state.messages} message(s) dans la messagerie du dossier`,
      done: state.messages >= 2,
    },
    {
      label: 'Suivi visible dans l’espace entreprise',
      detail: r ? `Statut actuel : ${r.status}` : '—',
      done: r ? ['assigned', 'mission_created', 'closed'].includes(r.status) : false,
    },
  ];
  return {
    key: 'client-entreprise',
    number: 2,
    title: 'Client entreprise — demande structure et retour',
    objective: 'L’entreprise formule une demande, l’équipe la traite et le retour est consultable dans son espace.',
    actor: { label: 'Client entreprise', email: 'client.entreprise@allbusiness', password: 'allbusiness', role: 'client_company' },
    steps,
    records: r
      ? [
          { label: 'Demande', value: r.reference, status: r.status, href: `/demandes/${r.public_id}` },
          { label: 'Budget', value: `${Number(r.budget_fcfa ?? 0).toLocaleString('fr-FR')} FCFA` },
          { label: 'Agent en charge', value: r.agent_name ?? 'Non affecté' },
        ]
      : [],
    amounts: null,
  };
}

async function scenarioThree() {
  const m = await missionState('MSI-SIM-003');
  const notified = m
    ? await queryOne<{ n: number }>(
        `SELECT COUNT(*) AS n FROM notifications n
         JOIN missions mm ON mm.provider_user_id = n.user_id
         WHERE mm.public_id = 'MSI-SIM-003' AND n.event = 'mission.order_sent'
           AND n.body LIKE '%MSI-SIM-003%'`,
      )
    : null;
  const status = m?.status ?? 'introuvable';
  const sent = Boolean(m) && status !== 'draft_order';
  const accepted = ['accepted', 'deposit_pending', 'in_progress', 'evidence_submitted', 'awaiting_client_confirmation', 'completed', 'closed'].includes(status);
  const started = ['in_progress', 'evidence_submitted', 'awaiting_client_confirmation', 'completed', 'closed'].includes(status);
  const evidenced = ['evidence_submitted', 'awaiting_client_confirmation', 'completed', 'closed'].includes(status);
  const confirmed = DONE_MISSION.includes(status);
  const closed = status === 'closed';
  const steps: Step[] = [
    {
      label: 'Ordre de mission généré et envoyé',
      detail: m ? `${m.public_id} — commission ${Number(m.commission_rate_bp) / 100} %` : 'Mission MSI-SIM-003 introuvable',
      done: sent,
    },
    {
      label: 'Prestataire notifié',
      detail: Number(notified?.n ?? 0) > 0 ? 'Notification in-app reçue par le prestataire' : 'Aucune notification enregistrée',
      done: Number(notified?.n ?? 0) > 0,
    },
    { label: 'Mission acceptée par le prestataire', detail: `Statut : ${status}`, done: accepted },
    { label: 'Prestation démarrée et preuves déposées', detail: 'Photos, notes et attestation dans la mission', done: evidenced && started },
    { label: 'Exécution confirmée par le client', detail: confirmed ? 'Confirmation client enregistrée' : 'En attente de la confirmation client', done: confirmed },
    { label: 'Mission clôturée', detail: closed ? 'Dossier clôturé' : 'Clôture après confirmation', done: closed },
  ];
  return {
    key: 'attribution-mission',
    number: 3,
    title: 'Attribution et exécution d’une mission',
    objective: 'Le prestataire reçoit l’ordre de mission PDF, accepte, exécute et le client confirme la prestation.',
    actor: { label: 'Prestataire', email: 'prestataire@allbusiness', password: 'allbusiness', role: 'provider' },
    steps,
    records: m
      ? [
          { label: 'Mission', value: m.public_id, status: m.status, href: `/missions/${m.public_id}` },
          { label: 'Ordre de mission PDF', value: 'Télécharger', href: `/missions/${m.public_id}` },
          { label: 'Client', value: m.client_name ?? '—' },
          { label: 'Prestataire', value: m.provider_name ?? '—' },
          { label: 'Montant', value: `${Number(m.amount).toLocaleString('fr-FR')} FCFA` },
        ]
      : [],
    amounts: m
      ? {
          missionAmount: Number(m.amount),
          commissionRatePct: Number(m.commission_rate_bp) / 100,
          commissionAmount: Math.floor((Number(m.amount) * Number(m.commission_rate_bp)) / 10000),
          providerNet: Number(m.amount) - Math.floor((Number(m.amount) * Number(m.commission_rate_bp)) / 10000),
        }
      : null,
  };
}

async function scenarioFour() {
  const m = await missionState('MSI-SIM-004');
  const paid = m
    ? await queryOne<{ total: number }>(
        `SELECT COALESCE(SUM(amount), 0) AS total FROM payments
         WHERE mission_id = (SELECT id FROM missions WHERE public_id = ?)
           AND status IN ('confirmed', 'reconciled')`,
        ['MSI-SIM-004'],
      )
    : null;
  const commission = m
    ? await queryOne<{ total: number }>(
        `SELECT COALESCE(SUM(c.amount), 0) AS total FROM commissions c
         WHERE c.mission_id = (SELECT id FROM missions WHERE public_id = ?) AND c.kind = 'charge'`,
        ['MSI-SIM-004'],
      )
    : null;
  const payout = m
    ? await queryOne<{ amount: number; status: string; public_id: string }>(
        `SELECT amount, status, public_id FROM payouts
         WHERE mission_id = (SELECT id FROM missions WHERE public_id = ?)
         ORDER BY id DESC LIMIT 1`,
        ['MSI-SIM-004'],
      )
    : null;
  const receiptCount = m
    ? await queryOne<{ n: number }>(
        `SELECT COUNT(*) AS n FROM receipts
         WHERE mission_id = (SELECT id FROM missions WHERE public_id = ?)`,
        ['MSI-SIM-004'],
      )
    : null;

  const status = m?.status ?? 'introuvable';
  const clientPaid = Number(paid?.total ?? 0);
  const commissionAmount = Number(commission?.total ?? 0);
  const providerPaid = Number(payout?.amount ?? 0);
  const steps: Step[] = [
    {
      label: 'Prestation exécutée et réceptionnée',
      detail: m ? `${m.public_id} — ${status}` : 'Mission MSI-SIM-004 introuvable',
      done: DONE_MISSION.includes(status),
    },
    {
      label: 'Paiement du client encaissé',
      detail: `${clientPaid.toLocaleString('fr-FR')} FCFA confirmés`,
      done: Boolean(m) && clientPaid >= Number(m?.amount ?? 0),
    },
    {
      label: 'Commission ALL BUSINESS calculée',
      detail: `${commissionAmount.toLocaleString('fr-FR')} FCFA (${m ? Number(m.commission_rate_bp) / 100 : 0} %)`,
      done: commissionAmount > 0,
    },
    {
      label: 'Part du prestataire déterminée',
      detail: `${(Number(m?.amount ?? 0) - commissionAmount).toLocaleString('fr-FR')} FCFA nets pour le prestataire`,
      done: Boolean(m) && Number(m?.amount ?? 0) - commissionAmount > 0,
    },
    {
      label: 'Reversement exécuté et reçus émis',
      detail: payout ? `${payout.public_id} — ${payout.status} · ${Number(receiptCount?.n ?? 0)} reçu(s)` : 'Aucun reversement',
      done: Boolean(payout) && ['approved', 'paid'].includes(payout!.status) && Number(receiptCount?.n ?? 0) > 0,
    },
  ];
  return {
    key: 'paiement-commission',
    number: 4,
    title: 'Paiement et commission ALL BUSINESS',
    objective: 'Le centre d’appels fixe le montant et la commission ; les paiements, reçus et le reversement sont traçés.',
    actor: { label: 'Responsable financier', email: 'resp.financier@allbusiness', password: 'allbusiness', role: 'finance_validator' },
    steps,
    records: m
      ? [
          { label: 'Mission', value: m.public_id, status: m.status, href: `/missions/${m.public_id}` },
          { label: 'Paiements', value: `${clientPaid.toLocaleString('fr-FR')} FCFA encaissés`, href: '/paiements' },
          { label: 'Reçu(s)', value: `${Number(receiptCount?.n ?? 0)} document(s)`, href: '/recus' },
          { label: 'Reversement', value: payout ? `${payout.public_id} (${payout.status})` : 'Non exécuté', href: '/reversements' },
        ]
      : [],
    amounts: m
      ? {
          missionAmount: Number(m.amount),
          commissionRatePct: Number(m.commission_rate_bp) / 100,
          commissionAmount,
          providerNet: Number(m.amount) - commissionAmount,
          clientPaid,
          providerPaid,
          providerName: m.provider_name,
        }
      : null,
  };
}

async function scenarioFive() {
  const product = await queryOne<{
    public_id: string;
    name: string;
    status: string;
    price_fcfa: number;
    review_reason: string | null;
    reviewed_at: string | null;
    owner_name: string | null;
  }>(
    `SELECT p.public_id, p.name, p.status, p.price_fcfa, p.review_reason, p.reviewed_at,
            COALESCE(u.business_name, TRIM(CONCAT(u.first_name, ' ', u.last_name))) AS owner_name
     FROM products p JOIN users u ON u.id = p.owner_user_id
     WHERE p.public_id = 'P-SIM-005'`,
  );
  const notification = product
    ? await queryOne<{ n: number }>(
        `SELECT COUNT(*) AS n FROM notifications n
         JOIN products pp ON pp.owner_user_id = n.user_id
         WHERE pp.public_id = 'P-SIM-005' AND n.event IN ('product.approved', 'product.rejected')`,
      )
    : null;
  const status = product?.status ?? 'introuvable';
  const reviewed = Boolean(product) && status !== 'pending_review';
  const published = status === 'published';
  const vendorNotified = Number(notification?.n ?? 0) > 0;
  const steps: Step[] = [
    {
      label: 'Demande de publication déposée par le vendeur',
      detail: product ? `${product.public_id} — ${product.name}` : 'Annonce P-SIM-005 introuvable',
      done: Boolean(product),
    },
    {
      label: 'Examen par l’administrateur principal',
      detail: reviewed ? (status === 'rejected' ? 'Publication rejetée avec motif' : 'Publication approuvée') : 'En attente dans /publications',
      done: reviewed,
    },
    {
      label: 'Retour communiqué au vendeur',
      detail: product?.review_reason
        ? `Motif enregistré et notifié : ${product.review_reason}`
        : vendorNotified
          ? 'Décision notifiée dans l’espace vendeur'
          : 'Aucune décision notifiée pour le moment',
      done: reviewed && vendorNotified,
    },
    {
      label: 'Annonce publiée et retrouvée dans l’espace vendeur',
      detail: published ? 'Visible dans « Mes publications » et dans le marché' : 'Disponible après approbation',
      done: published,
    },
  ];
  return {
    key: 'publication-vendeur',
    number: 5,
    title: 'Publication d’une annonce par un vendeur',
    objective: 'Le vendeur soumet son annonce, l’administrateur l’examine et le vendeur retrouve la décision et l’annonce.',
    actor: { label: 'Vendeur', email: 'vendeur@allbusiness', password: 'allbusiness', role: 'vendeur' },
    steps,
    records: product
      ? [
          { label: 'Annonce', value: `${product.public_id} — ${product.name}`, status, href: '/mes-produits' },
          { label: 'Prix', value: `${Number(product.price_fcfa).toLocaleString('fr-FR')} FCFA` },
          { label: 'Décision', value: product.review_reason ?? (reviewed ? status : 'En attente'), href: '/publications' },
        ]
      : [],
    amounts: product
      ? { publicationPrice: Number(product.price_fcfa), reviewStatus: status }
      : null,
  };
}

/** GET /api/v1/simulations — état temps réel des cinq scénarios (admin). */
simulationsRouter.get('/', requirePermission('users.manage'), async (_req, res) => {
  const scenarios = await Promise.all([scenarioOne(), scenarioTwo(), scenarioThree(), scenarioFour(), scenarioFive()]);
  const enriched = scenarios.map((scenario) => {
    const done = scenario.steps.filter((step) => step.done).length;
    const total = scenario.steps.length;
    const progress = total === 0 ? 0 : Math.round((done / total) * 100);
    return {
      ...scenario,
      progress,
      state: progress === 100 ? 'completed' : done === 0 ? 'pending' : 'in_progress',
      nextStep: scenario.steps.find((step) => !step.done)?.label ?? null,
    };
  });
  const globalProgress = Math.round(
    enriched.reduce((sum, scenario) => sum + scenario.progress, 0) / enriched.length,
  );
  ok(res, {
    scenarios: enriched,
    globalProgress,
    completedScenarios: enriched.filter((scenario) => scenario.state === 'completed').length,
    generatedAt: new Date().toISOString(),
  });
});
