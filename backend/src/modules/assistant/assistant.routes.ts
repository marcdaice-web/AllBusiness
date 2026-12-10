// Assistant d'analyse des dossiers — aide à la décision, JAMAIS décisionnaire.
// Le service produit une analyse déterministe et explicable (informations
// manquantes, incohérences, prestataires proposés) à partir des données du
// dossier. L'agent ou le responsable financier conserve toujours la décision :
// chaque proposition peut être acceptée, rejetée, modifiée, refaite ou annulée,
// et chaque choix humain est journalisé (audit + notification).
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';

export const assistantRouter = Router();
assistantRouter.use(authenticate);

interface RequestRow {
  id: number;
  public_id: string;
  reference: string | null;
  title: string;
  description: string;
  location: string;
  budget_fcfa: number | null;
  contact_phone: string | null;
  desired_start_date: Date | null;
  desired_end_date: Date | null;
  constraints_text: string | null;
  status: string;
  category_id: number | null;
  category_name: string | null;
  client_public_id: string;
  client_name: string | null;
  kyc_status: string | null;
  attached_documents: number;
  mission_count: number;
  assigned_agent_id: number | null;
  assigned_agent_public_id: string | null;
  assigned_agent_name: string | null;
}

export interface Finding {
  id: string;
  level: 'info' | 'warning' | 'error';
  field: string;
  message: string;
  suggestion?: string;
}

interface ProviderSuggestion {
  publicId: string;
  name: string;
  yearsExperience: number | null;
  areas: string[];
  matchScore: number;
  reasons: string[];
}

function isInternal(actor: { permissions: Set<string> }): boolean {
  return (
    actor.permissions.has('request.view_all') ||
    actor.permissions.has('request.update') ||
    actor.permissions.has('request.assign') ||
    actor.permissions.has('payment.view_all') ||
    actor.permissions.has('mission.create_order')
  );
}

async function loadRequest(publicId: string): Promise<RequestRow> {
  const row = await queryOne<RequestRow>(
    `SELECT r.id, r.public_id, r.reference, r.title, r.description, r.location,
            r.budget_fcfa, r.contact_phone, r.desired_start_date, r.desired_end_date,
            r.constraints_text, r.status, r.category_id,
            c.name AS category_name, u.public_id AS client_public_id,
            COALESCE(NULLIF(u.business_name, ''), NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''), u.email) AS client_name,
            (SELECT k.status FROM kyc_cases k WHERE k.user_id = r.client_user_id ORDER BY k.id DESC LIMIT 1) AS kyc_status,
            (SELECT COUNT(*) FROM request_attachments a WHERE a.request_id = r.id) AS attached_documents,
            (SELECT COUNT(*) FROM missions m WHERE m.request_id = r.id) AS mission_count,
            r.assigned_agent_id,
            a.public_id AS assigned_agent_public_id,
            COALESCE(NULLIF(CONCAT_WS(' ', a.first_name, a.last_name), ''), a.business_name, a.email) AS assigned_agent_name
     FROM service_requests r
     LEFT JOIN service_categories c ON c.id = r.category_id
     JOIN users u ON u.id = r.client_user_id
     LEFT JOIN users a ON a.id = r.assigned_agent_id
     WHERE r.public_id = ?`,
    [publicId],
  );
  if (!row) throw AppError.notFound('Demande introuvable');
  return row;
}

function buildFindings(r: RequestRow): Finding[] {
  const findings: Finding[] = [];

  if (r.description.trim().length < 30) {
    findings.push({
      id: 'description-courte',
      level: 'warning',
      field: 'description',
      message: 'La description est trop courte pour qualifier précisément le besoin.',
      suggestion: 'Demandez au client de préciser le contexte, le résultat attendu et les contraintes.',
    });
  }
  if (!r.category_name) {
    findings.push({
      id: 'secteur-manquant',
      level: 'error',
      field: 'category',
      message: 'Aucun secteur ni service n’est rattaché à la demande.',
      suggestion: 'Sélectionnez le secteur correspondant avant de transmettre le dossier.',
    });
  }
  if (!r.location.trim()) {
    findings.push({
      id: 'lieu-manquant',
      level: 'error',
      field: 'location',
      message: 'Le lieu d’intervention est absent.',
      suggestion: 'Complétez la ville ou la zone avant toute affectation.',
    });
  }
  if (!r.budget_fcfa || Number(r.budget_fcfa) <= 0) {
    findings.push({
      id: 'budget-manquant',
      level: 'warning',
      field: 'budgetFcfa',
      message: 'Aucun budget indicatif n’est renseigné.',
      suggestion: 'Recueillez une fourchette budgétaire pour orienter les prestataires.',
    });
  }
  if (!r.contact_phone) {
    findings.push({
      id: 'telephone-manquant',
      level: 'warning',
      field: 'contactPhone',
      message: 'Aucun numéro de contact n’est associé au dossier.',
      suggestion: 'Demandez un numéro joignable pour la coordination de la mission.',
    });
  }
  if (!r.desired_start_date) {
    findings.push({
      id: 'date-manquante',
      level: 'info',
      field: 'desiredStartDate',
      message: 'La date souhaitée n’est pas précisée.',
      suggestion: 'Confirmez une période cible avec le client.',
    });
  }
  if (r.desired_start_date && r.desired_end_date && new Date(r.desired_end_date) < new Date(r.desired_start_date)) {
    findings.push({
      id: 'dates-incoherentes',
      level: 'error',
      field: 'desiredEndDate',
      message: 'La date de fin précède la date de début.',
      suggestion: 'Corrigez la période souhaitée.',
    });
  }
  if (r.attached_documents === 0) {
    findings.push({
      id: 'pieces-manquantes',
      level: 'info',
      field: 'attachments',
      message: 'Aucune pièce jointe n’est disponible.',
      suggestion: 'Demandez photos, devis ou documents utiles à la qualification.',
    });
  }
  if (r.kyc_status !== 'approved') {
    findings.push({
      id: 'kyc-non-valide',
      level: 'warning',
      field: 'kyc',
      message:
        r.kyc_status === 'pending' || r.kyc_status === 'in_review'
          ? 'Le dossier KYC du client est encore en cours de vérification.'
          : 'Le client n’a pas de dossier KYC validé.',
      suggestion: 'Invitez le client à compléter son identification avant l’engagement financier.',
    });
  }
  if (!r.assigned_agent_id) {
    findings.push({
      id: 'agent-non-affecte',
      level: 'info',
      field: 'assignedAgent',
      message: 'Aucun agent n’est encore responsable de ce dossier.',
      suggestion: 'Affectez un agent du centre d’appels pour le suivi.',
    });
  }
  if (r.mission_count > 0 && !['assigned', 'mission_created', 'closed'].includes(r.status)) {
    findings.push({
      id: 'statut-incoherent',
      level: 'warning',
      field: 'status',
      message: 'Une mission existe déjà alors que la demande n’est pas marquée comme affectée.',
      suggestion: 'Vérifiez le statut de la demande avec le responsable des opérations.',
    });
  }

  if (findings.length === 0) {
    findings.push({
      id: 'dossier-complet',
      level: 'info',
      field: 'general',
      message: 'Le dossier réunit les informations essentielles à sa qualification.',
      suggestion: 'Vous pouvez le transmettre au responsable des opérations pour validation.',
    });
  }
  return findings;
}

async function suggestProviders(r: RequestRow): Promise<ProviderSuggestion[]> {
  if (!r.category_id) return [];
  const rows = await query<Record<string, unknown>[]>(
    `SELECT u.public_id, u.first_name, u.last_name, u.business_name,
            pp.years_experience,
            MAX(k.status = 'approved') AS kyc_ok,
            GROUP_CONCAT(DISTINCT psa.area_name SEPARATOR '|') AS areas,
            MAX(c.id = ? OR c.parent_id = ?) AS same_sector
     FROM provider_profiles pp
     JOIN users u ON u.id = pp.user_id
     LEFT JOIN provider_specialties ps ON ps.provider_id = pp.id
     LEFT JOIN service_categories c ON c.id = ps.category_id
     LEFT JOIN provider_service_areas psa ON psa.provider_id = pp.id
     LEFT JOIN kyc_cases k ON k.user_id = pp.user_id
     WHERE u.status = 'active' AND pp.status = 'active'
     GROUP BY u.id, u.public_id, u.first_name, u.last_name, u.business_name, pp.years_experience
     HAVING same_sector = 1
     ORDER BY kyc_ok DESC, pp.years_experience DESC
     LIMIT 6`,
    [r.category_id, r.category_id],
  );

  const location = r.location.toLowerCase();
  return rows.map((row) => {
    const areas = String(row.areas ?? '').split('|').filter(Boolean);
    const reasons: string[] = [];
    let score = 40;
    if (Number(row.same_sector) === 1) { score += 25; reasons.push('Spécialité correspondant au secteur'); }
    if (Number(row.kyc_ok) === 1) { score += 20; reasons.push('Dossier KYC validé'); } else { reasons.push('KYC à vérifier'); }
    if (areas.some((area) => location.includes(area.toLowerCase()) || area.toLowerCase().includes(location))) {
      score += 15;
      reasons.push('Zone d’intervention compatible');
    }
    if (Number(row.years_experience) >= 5) { score += 10; reasons.push('Expérience confirmée'); }
    return {
      publicId: String(row.public_id),
      name:
        (row.business_name as string | null) ||
        `${(row.first_name as string | null) ?? ''} ${(row.last_name as string | null) ?? ''}`.trim() ||
        'Prestataire',
      yearsExperience: row.years_experience === null ? null : Number(row.years_experience),
      areas,
      matchScore: Math.min(99, score),
      reasons,
    };
  });
}

// Analyse d'aide à la décision. Elle est refusée dès que le dossier est déjà
// traité (approved, assigned, mission_created, in_progress, completed) ou clôturé
// (closed, cancelled, rejected) ; aucune automatisation n'est proposée sur un
// dossier dont la décision est déjà actée.
const BLOCKED_STATUSES = new Set([
  'approved',
  'assigned',
  'mission_created',
  'in_progress',
  'completed',
  'closed',
  'cancelled',
  'rejected',
]);

/** Message professionnel en français selon l'état réel du dossier. */
function unavailableMessage(status: string): string {
  if (status === 'mission_created') {
    return "L'analyse de l'IA n'est pas disponible pour un dossier déjà créé.";
  }
  if (status === 'assigned' || status === 'approved' || status === 'in_progress') {
    return "L'analyse de l'IA n'est pas disponible pour un dossier déjà affecté.";
  }
  return "L'analyse de l'IA n'est pas disponible pour un dossier déjà clôturé.";
}

interface AssistantDecisionRow {
  action: 'accept' | 'reject' | 'modify' | 'redo' | 'cancel';
  note: string | null;
  decided_at: Date;
}

async function latestDecision(requestId: number): Promise<AssistantDecisionRow | null> {
  return queryOne<AssistantDecisionRow>(
    `SELECT action, note, decided_at FROM assistant_decisions
     WHERE request_id = ? ORDER BY id DESC LIMIT 1`,
    [requestId],
  );
}

async function analyze(publicId: string, allowCreated = false) {
  const request = await loadRequest(publicId);
  if (BLOCKED_STATUSES.has(request.status) && !(allowCreated && request.status === 'mission_created')) {
    throw AppError.invalidTransition(unavailableMessage(request.status));
  }
  const decision = await latestDecision(request.id);
  const findings = buildFindings(request);
  const providers = await suggestProviders(request);
  const totalChecks = 10;
  const failed = findings.filter((f) => f.level !== 'info').length;
  const completeness = Math.max(0, Math.round(((totalChecks - failed) / totalChecks) * 100));
  return {
    request: {
      publicId: request.public_id,
      reference: request.reference,
      title: request.title,
      status: request.status,
      clientName: request.client_name,
      categoryName: request.category_name,
      location: request.location,
      kycStatus: request.kyc_status,
      // Prise en charge par l'agent du centre d'appel : information transmise à
      // l'assistant. Elle n'implique aucune validation KYC.
      takenInCharge: Boolean(request.assigned_agent_id),
      assignedAgent: request.assigned_agent_id
        ? { publicId: request.assigned_agent_public_id, name: request.assigned_agent_name }
        : null,
    },
    completeness,
    findings,
    providers,
    summary:
      decision?.action === 'modify' && decision.note
        ? decision.note
        : findings.some((f) => f.level === 'error')
          ? 'Des informations bloquantes manquent : le dossier ne doit pas être transmis en l’état.'
          : findings.some((f) => f.level === 'warning')
            ? 'Le dossier est exploitable, mais des précisions amélioreraient sa qualité.'
            : 'Le dossier paraît complet. La décision de transmission reste humaine.',
    decision: decision
      ? {
          action: decision.action,
          note: decision.note,
          decidedAt: decision.decided_at,
          locked: ['accept', 'reject', 'cancel'].includes(decision.action),
        }
      : null,
    generatedAt: new Date().toISOString(),
    disclaimer:
      'Analyse d’aide à la décision générée à partir des données du dossier. Elle ne constitue ni une validation ni une garantie ; toute décision est prise par un utilisateur habilité.',
  };
}

/** GET /api/v1/assistant/requests/:publicId — analyse et recommandations. */
assistantRouter.get('/requests/:publicId', async (req, res) => {
  const auth = req.auth!;
  if (!isInternal(auth)) throw AppError.forbidden('Assistant réservé aux acteurs internes habilités');
  // Le responsable des opérations analyse une demande validée pour choisir le
  // prestataire : son périmètre autorise les dossiers déjà créés en mission.
  const allowCreated = auth.permissions.has('mission.create_order');
  ok(res, await analyze(req.params.publicId, allowCreated));
});

const decisionSchema = z.object({
  action: z.enum(['accept', 'reject', 'modify', 'redo', 'cancel']),
  note: z.string().trim().max(1000).optional(),
  /** Champs proposés que l'agent choisit d'appliquer (validation humaine explicite). */
  appliedSuggestions: z.array(z.string().max(120)).max(30).optional(),
});

/** POST /api/v1/assistant/requests/:publicId/decision — validation humaine. */
assistantRouter.post(
  '/requests/:publicId/decision',
  validate(decisionSchema),
  async (req, res) => {
    const auth = req.auth!;
    if (!isInternal(auth)) throw AppError.forbidden('Assistant réservé aux acteurs internes habilités');
    const body = req.body as z.infer<typeof decisionSchema>;
    if ((body.action === 'reject' || body.action === 'cancel') && !body.note?.trim()) {
      throw AppError.validation('Un motif est requis pour rejeter ou annuler une proposition');
    }

    const request = await loadRequest(req.params.publicId);
    const labels: Record<string, string> = {
      accept: 'Proposition acceptée',
      reject: 'Proposition rejetée',
      modify: 'Proposition modifiée',
      redo: 'Analyse relancée',
      cancel: 'Proposition annulée',
    };

    // Une décision déjà actée (acceptée, rejetée ou annulée) ne peut plus être
    // rejouée : les boutons correspondants sont retirés de l'interface.
    const previous = await latestDecision(request.id);
    if (previous && ['accept', 'reject', 'cancel'].includes(previous.action)) {
      throw AppError.invalidTransition('Cette proposition a déjà été traitée : aucune nouvelle décision n’est possible.');
    }

    // Enregistrement réel de la décision humaine dans le dossier.
    await execute(
      null,
      `INSERT INTO assistant_decisions (request_id, action, note, applied_suggestions, decided_by)
       VALUES (?, ?, ?, ?, ?)`,
      [
        request.id,
        body.action,
        body.note?.trim() || null,
        body.appliedSuggestions?.length ? JSON.stringify(body.appliedSuggestions) : null,
        auth.id,
      ],
    );

    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: `assistant.${body.action}`,
      entityType: 'service_request',
      entityId: request.public_id,
      reason: body.note ?? null,
      context: { appliedSuggestions: body.appliedSuggestions ?? [] },
    });

    // Aucune notification automatique au responsable des opérations :
    // l'utilisation de l'assistance IA est une activité interne de l'agent.

    ok(res, {
      publicId: request.public_id,
      action: body.action,
      label: labels[body.action],
      note: body.note ?? null,
      decidedBy: auth.publicId,
      decidedAt: new Date().toISOString(),
      reanalyze: body.action === 'redo',
      locked: ['accept', 'reject', 'cancel'].includes(body.action),
    });
  },
);
