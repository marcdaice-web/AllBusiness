// Modèle d'ordre de mission ALL BUSINESS — structuré, modifiable par le
// responsable des opérations et exportable au format Word (.doc).
// Le contenu est stocké en base (mission_order_templates), jamais codé en dur
// dans l'interface : le PDF et le Word sont générés depuis la même source.
import { AppError } from '../../common/errors/app-error.js';
import { execute, queryOne } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';

export interface MissionOrderTemplate {
  intro: string;
  paymentTerms: string;
  obligations: string;
  startConditions: string;
  closureConditions: string;
  incidentTerms: string;
  footerNote: string;
  agentBlockTitle: string;
  agentSignatureLabel: string;
  providerBlockTitle: string;
  providerSignatureLabel: string;
}

export const DEFAULT_TEMPLATE: MissionOrderTemplate = {
  intro:
    "La présente ordre de mission formalise la prestation confiée par le client au prestataire dans le cadre de la mise en relation assurée par ALL BUSINESS. Les parties s’engagent à respecter les conditions ci-dessous.",
  paymentTerms:
    "Acompte à l’acceptation de l’ordre, solde après confirmation de l’exécution par le client.",
  obligations:
    "Exécuter la prestation avec diligence, fournir les preuves d’exécution et signaler sans délai toute difficulté.",
  startConditions:
    "La prestation démarre après confirmation de l’acompte requis et signature électronique du prestataire.",
  closureConditions:
    "La mission est clôturée après confirmation du client ou à l’expiration du délai de confirmation.",
  incidentTerms:
    "Tout incident est signalé dans la messagerie du dossier ; ALL BUSINESS en assure le suivi.",
  footerNote:
    "Document généré par ALL BUSINESS. Toute modification ultérieure crée une nouvelle version de l’ordre de mission.",
  agentBlockTitle: "Agent du centre d’appel ALL BUSINESS",
  agentSignatureLabel: "Signature électronique de l’agent",
  providerBlockTitle: "Prestataire",
  providerSignatureLabel: "Signature électronique du prestataire",
};

interface TemplateRow {
  id: number;
  name: string;
  content: string | MissionOrderTemplate;
  updated_at: Date | null;
  updated_by_public_id: string | null;
}

function normalize(raw: string | MissionOrderTemplate): MissionOrderTemplate {
  const value = typeof raw === 'string' ? (JSON.parse(raw) as Partial<MissionOrderTemplate>) : raw;
  return {
    intro: String(value.intro ?? DEFAULT_TEMPLATE.intro).slice(0, 2000),
    paymentTerms: String(value.paymentTerms ?? DEFAULT_TEMPLATE.paymentTerms).slice(0, 2000),
    obligations: String(value.obligations ?? DEFAULT_TEMPLATE.obligations).slice(0, 2000),
    startConditions: String(value.startConditions ?? DEFAULT_TEMPLATE.startConditions).slice(0, 2000),
    closureConditions: String(value.closureConditions ?? DEFAULT_TEMPLATE.closureConditions).slice(0, 2000),
    incidentTerms: String(value.incidentTerms ?? DEFAULT_TEMPLATE.incidentTerms).slice(0, 2000),
    footerNote: String(value.footerNote ?? DEFAULT_TEMPLATE.footerNote).slice(0, 1000),
    agentBlockTitle: String(value.agentBlockTitle ?? DEFAULT_TEMPLATE.agentBlockTitle).slice(0, 160),
    agentSignatureLabel: String(value.agentSignatureLabel ?? DEFAULT_TEMPLATE.agentSignatureLabel).slice(0, 160),
    providerBlockTitle: String(value.providerBlockTitle ?? DEFAULT_TEMPLATE.providerBlockTitle).slice(0, 160),
    providerSignatureLabel: String(value.providerSignatureLabel ?? DEFAULT_TEMPLATE.providerSignatureLabel).slice(0, 160),
  };
}

export async function readActiveTemplate(): Promise<{
  id: number | null;
  name: string;
  content: MissionOrderTemplate;
  updatedAt: Date | null;
  updatedByPublicId: string | null;
}> {
  const row = await queryOne<TemplateRow>(
    `SELECT t.id, t.name, t.content, t.updated_at, u.public_id AS updated_by_public_id
     FROM mission_order_templates t
     LEFT JOIN users u ON u.id = t.updated_by
     WHERE t.is_active = 1
     ORDER BY t.id DESC LIMIT 1`,
  );
  if (!row) {
    return {
      id: null,
      name: 'Modèle ALL BUSINESS — ordre de mission',
      content: DEFAULT_TEMPLATE,
      updatedAt: null,
      updatedByPublicId: null,
    };
  }
  return {
    id: row.id,
    name: row.name,
    content: normalize(row.content),
    updatedAt: row.updated_at,
    updatedByPublicId: row.updated_by_public_id,
  };
}

export async function saveTemplate(
  actor: { id: number; publicId: string },
  content: MissionOrderTemplate,
): Promise<{ id: number; content: MissionOrderTemplate }> {
  const normalized = normalize(content);
  const current = await readActiveTemplate();
  if (current.id) {
    await execute(
      null,
      'UPDATE mission_order_templates SET content = ?, updated_by = ? WHERE id = ? AND is_active = 1',
      [JSON.stringify(normalized), actor.id, current.id],
    );
    await audit({
      actorId: actor.id,
      actorLabel: actor.publicId,
      action: 'mission.template_updated',
      entityType: 'mission_order_template',
      entityId: String(current.id),
    });
    return { id: current.id, content: normalized };
  }
  const result = await execute(
    null,
    `INSERT INTO mission_order_templates (name, content, is_active, updated_by)
     VALUES ('Modèle ALL BUSINESS — ordre de mission', ?, 1, ?)`,
    [JSON.stringify(normalized), actor.id],
  );
  const id = (result as unknown as { insertId?: number }).insertId ?? 0;
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'mission.template_created',
    entityType: 'mission_order_template',
    entityId: String(id),
  });
  return { id, content: normalized };
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Modèle Word (.doc) directement ouvrable et modifiable dans Microsoft Word.
 * Le format HTML Word évite une dépendance binaire tout en conservant les styles,
 * les tableaux et les champs à compléter.
 */
export function renderTemplateWord(input: {
  name: string;
  content: MissionOrderTemplate;
  updatedAt?: Date | null;
}): Buffer {
  const t = input.content;
  const date = input.updatedAt
    ? new Date(input.updatedAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
    : new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  const rows: [string, string][] = [
    ['Objet de la mission', '{{objet}}'],
    ['Client', '{{client}}'],
    ['Prestataire retenu', '{{prestataire}}'],
    ['Lieu d’intervention', '{{lieu}}'],
    ['Dates prévues', '{{dates}}'],
    ['Montant convenu', '{{montant}}'],
    ['Acompte requis', '{{acompte}}'],
    ['Commission ALL BUSINESS', '{{commission}}'],
    ['Net prestataire', '{{net_prestataire}}'],
  ];
  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<title>${escapeHtml(input.name)}</title>
<style>
  @page { size: A4; margin: 1.8cm; }
  body { font-family: Calibri, Arial, sans-serif; color: #1f2937; font-size: 10.5pt; line-height: 1.45; }
  .brand { background: #101d2c; color: #ffffff; padding: 18px 22px; }
  .brand h1 { margin: 0; font-size: 20pt; letter-spacing: .04em; }
  .brand p { margin: 4px 0 0; color: #bfdbfe; font-size: 9pt; }
  .tag { display: inline-block; background: #2563eb; color: #fff; padding: 5px 10px; font-size: 9pt; font-weight: bold; }
  h2 { color: #2563eb; font-size: 11pt; margin: 20px 0 6px; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px 9px; vertical-align: top; }
  th { background: #eef4ff; text-align: left; width: 31%; }
  .note { background: #f8fafc; border-left: 4px solid #2563eb; padding: 10px 12px; }
  .signatures { width: 100%; margin-top: 26px; }
  .signatures td { width: 50%; height: 95px; border: 1px solid #94a3b8; }
  .muted { color: #64748b; font-size: 8.5pt; }
</style>
</head>
<body>
  <div class="brand">
    <h1>ALL BUSINESS</h1>
    <p>Plateforme de mise en relation économique — Congo-Brazzaville</p>
    <p><strong>MODÈLE D’ORDRE DE MISSION</strong> · modifiable par le responsable des opérations</p>
  </div>
  <p class="tag">Version du ${escapeHtml(date)}</p>
  <p>${escapeHtml(t.intro)}</p>

  <h2>Références de la mission</h2>
  <table>
    ${rows.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join('')}
  </table>

  <h2>Conditions financières</h2>
  <p>${escapeHtml(t.paymentTerms)}</p>

  <h2>Conditions particulières</h2>
  <table>
    <tr><th>Obligations du prestataire</th><td>${escapeHtml(t.obligations)}</td></tr>
    <tr><th>Conditions de démarrage</th><td>${escapeHtml(t.startConditions)}</td></tr>
    <tr><th>Conditions de clôture</th><td>${escapeHtml(t.closureConditions)}</td></tr>
    <tr><th>Gestion des incidents</th><td>${escapeHtml(t.incidentTerms)}</td></tr>
  </table>

  <h2>Signatures électroniques</h2>
  <table class="signatures">
    <tr>
      <td>
        <strong>${escapeHtml(t.agentBlockTitle)}</strong><br>
        Nom et prénom : ______________________________<br>
        <span class="muted">${escapeHtml(t.agentSignatureLabel)}</span><br><br>
        Signature : ______________________________
      </td>
      <td>
        <strong>${escapeHtml(t.providerBlockTitle)}</strong><br>
        Nom et prénom : ______________________________<br>
        <span class="muted">${escapeHtml(t.providerSignatureLabel)}</span><br><br>
        Signature : ______________________________
      </td>
    </tr>
  </table>
  <p class="muted">${escapeHtml(t.footerNote)}</p>
</body>
</html>`;
  return Buffer.from(`\uFEFF${html}`, 'utf8');
}
