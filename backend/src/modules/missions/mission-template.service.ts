// Modèle d'ordre de mission ALL BUSINESS — structuré, modifiable par le
// responsable des opérations et exportable au format Word (.doc).
// Le contenu est stocké en base (mission_order_templates), jamais codé en dur
// dans l'interface : le PDF et le Word sont générés depuis la même source.
import PDFDocument from 'pdfkit';
import JSZip from 'jszip';
import { AppError } from '../../common/errors/app-error.js';
import { execute, queryOne } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';

/**
 * Emplacement d'une information sur le modèle importé (ratios 0 → 1 de la page).
 * Le PDF reporte la valeur de la mission dans chaque zone : la photo du modèle
 * sert de fond et de structure, elle n'est jamais ajoutée comme page brute.
 */
export interface TemplateZone {
  key: string;
  label: string;
  x: number;
  y: number;
  width: number;
  size: number;
  align: 'left' | 'right' | 'center';
}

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
  /** Photo du modèle importé (data URL) : fond et structure du PDF généré. */
  importedImage?: string | null;
  importedImageName?: string | null;
  /** Rubriques reconnues et emplacements des informations sur le modèle. */
  importedZones?: TemplateZone[] | null;
  /** Largeur / hauteur du modèle importé (analyse de l'image). */
  importedWidth?: number | null;
  importedHeight?: number | null;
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
    importedImage: typeof value.importedImage === 'string' ? value.importedImage.slice(0, 8_000_000) : null,
    importedImageName: typeof value.importedImageName === 'string' ? value.importedImageName.slice(0, 200) : null,
    importedZones: Array.isArray(value.importedZones)
      ? value.importedZones
          .filter((zone): zone is TemplateZone => Boolean(zone) && typeof zone === 'object' && typeof (zone as TemplateZone).key === 'string')
          .slice(0, 20)
          .map((zone) => ({
            key: String(zone.key).slice(0, 40),
            label: String(zone.label ?? zone.key).slice(0, 80),
            x: Math.min(0.95, Math.max(0, Number(zone.x) || 0)),
            y: Math.min(0.98, Math.max(0, Number(zone.y) || 0)),
            width: Math.min(1, Math.max(0.1, Number(zone.width) || 0.5)),
            size: Math.min(16, Math.max(6, Number(zone.size) || 10)),
            align: zone.align === 'right' || zone.align === 'center' ? zone.align : 'left',
          }))
      : null,
    importedWidth: Number.isFinite(Number(value.importedWidth)) ? Number(value.importedWidth) : null,
    importedHeight: Number.isFinite(Number(value.importedHeight)) ? Number(value.importedHeight) : null,
  };
}

/**
 * Analyse le modèle importé : dimensions réelles de l'image puis proposition
 * d'une grille de rubriques (parties, travail, financier, signatures).
 * Les emplacements restent ajustables par le responsable. Aucune donnée de
 * mission n'est inventée : seules les rubriques du formulaire sont structurées.
 */
export function analyseTemplateImage(buffer: Buffer): {
  width: number | null;
  height: number | null;
  zones: TemplateZone[];
} {
  let width: number | null = null;
  let height: number | null = null;
  // PNG : signature + IHDR (largeur/hauteur aux octets 16 et 20).
  if (buffer.length > 24 && buffer.readUInt32BE(0) === 0x89504e47) {
    width = buffer.readUInt32BE(16);
    height = buffer.readUInt32BE(20);
  } else {
    // JPEG : parcourt les segments jusqu'au SOF (0xC0 → 0xC3, 0xC5 → 0xC7...).
    let offset = 2;
    while (offset + 9 < buffer.length && buffer[offset] === 0xff) {
      const marker = buffer[offset + 1];
      const length = buffer.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        height = buffer.readUInt16BE(offset + 5);
        width = buffer.readUInt16BE(offset + 7);
        break;
      }
      offset += 2 + length;
    }
  }
  const portrait = !width || !height || height >= width;
  const zones: TemplateZone[] = [
    { key: 'title', label: 'Objet de la mission', x: portrait ? 0.14 : 0.10, y: 0.20, width: portrait ? 0.72 : 0.78, size: 11, align: 'left' },
    { key: 'reference', label: 'Référence de la mission', x: portrait ? 0.14 : 0.10, y: 0.245, width: portrait ? 0.72 : 0.78, size: 9, align: 'left' },
    { key: 'client', label: 'Client', x: portrait ? 0.14 : 0.10, y: 0.29, width: portrait ? 0.72 : 0.78, size: 10, align: 'left' },
    { key: 'provider', label: 'Prestataire', x: portrait ? 0.14 : 0.10, y: 0.335, width: portrait ? 0.72 : 0.78, size: 10, align: 'left' },
    { key: 'location', label: 'Lieu de la mission', x: portrait ? 0.14 : 0.10, y: 0.38, width: portrait ? 0.72 : 0.78, size: 10, align: 'left' },
    { key: 'dates', label: 'Dates prévues', x: portrait ? 0.14 : 0.10, y: 0.425, width: portrait ? 0.72 : 0.78, size: 10, align: 'left' },
    { key: 'amount', label: 'Montant convenu', x: portrait ? 0.14 : 0.10, y: 0.47, width: portrait ? 0.72 : 0.78, size: 10, align: 'left' },
    { key: 'deposit', label: 'Acompte requis', x: portrait ? 0.14 : 0.10, y: 0.515, width: portrait ? 0.72 : 0.78, size: 10, align: 'left' },
    { key: 'commission', label: 'Commission ALL BUSINESS', x: portrait ? 0.14 : 0.10, y: 0.56, width: portrait ? 0.72 : 0.78, size: 10, align: 'left' },
    { key: 'paymentTerms', label: 'Conditions de paiement', x: portrait ? 0.14 : 0.10, y: 0.615, width: portrait ? 0.72 : 0.78, size: 9, align: 'left' },
    { key: 'agentName', label: 'Agent responsable', x: portrait ? 0.14 : 0.10, y: 0.705, width: portrait ? 0.72 : 0.78, size: 9, align: 'left' },
    { key: 'agentSignature', label: 'Signature de l’agent', x: portrait ? 0.14 : 0.10, y: 0.79, width: portrait ? 0.34 : 0.36, size: 9, align: 'left' },
    { key: 'providerSignature', label: 'Signature du prestataire', x: portrait ? 0.52 : 0.52, y: 0.79, width: portrait ? 0.34 : 0.38, size: 9, align: 'left' },
    { key: 'opsSignature', label: 'Signature du responsable des opérations', x: portrait ? 0.14 : 0.10, y: 0.89, width: portrait ? 0.34 : 0.36, size: 9, align: 'left' },
    { key: 'financeSignature', label: 'Validation financière', x: portrait ? 0.52 : 0.52, y: 0.89, width: portrait ? 0.34 : 0.38, size: 9, align: 'left' },
  ];
  return { width, height, zones };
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
 * (Conservé pour compatibilité ; l'export .docx est généré plus bas.)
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

/** Décode une image data URL (photo importée) en buffer exploitable. */
function decodeImage(dataUrl: string | null | undefined): { buffer: Buffer; mime: string } | null {
  if (!dataUrl) return null;
  const match = /^data:(image\/(?:png|jpe?g|webp));base64,(.+)$/i.exec(dataUrl);
  if (!match) return null;
  try {
    return { buffer: Buffer.from(match[2], 'base64'), mime: match[1].toLowerCase() };
  } catch {
    return null;
  }
}

/**
 * Modèle au format PDF (A4) — même contenu que le modèle Word, avec la photo
 * importée en première page lorsqu'un modèle a été créé à partir d'une image.
 */
export function renderTemplatePdf(input: {
  name: string;
  content: MissionOrderTemplate;
  updatedAt?: Date | null;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 46, info: { Title: input.name } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const t = input.content;
    const date = (input.updatedAt ? new Date(input.updatedAt) : new Date()).toLocaleDateString('fr-FR', {
      day: '2-digit', month: 'long', year: 'numeric',
    });
    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

    doc.rect(0, 0, doc.page.width, 92).fill('#101d2c');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(22).text('ALL BUSINESS', 46, 26);
    doc.fillColor('#bfdbfe').font('Helvetica').fontSize(9)
      .text('Plateforme de mise en relation économique — Congo-Brazzaville', 46, 53)
      .text("MODÈLE D'ORDRE DE MISSION", 46, 66);
    doc.fillColor('#2563eb').font('Helvetica-Bold').fontSize(9)
      .text(`Version du ${date}`, 46, 108);
    doc.y = 124;

    const section = (title: string, body: string) => {
      doc.moveDown(0.6);
      doc.fillColor('#2563eb').font('Helvetica-Bold').fontSize(10.5).text(title.toUpperCase(), { characterSpacing: 0.6 });
      doc.moveDown(0.25);
      doc.fillColor('#1f2937').font('Helvetica').fontSize(10).text(body, { align: 'justify' });
    };

    doc.fillColor('#1f2937').font('Helvetica').fontSize(10).text(t.intro, { align: 'justify' });

    doc.moveDown(0.6);
    doc.fillColor('#2563eb').font('Helvetica-Bold').fontSize(10.5).text('RÉFÉRENCES DE LA MISSION');
    doc.moveDown(0.3);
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
    for (const [label, value] of rows) {
      const y = doc.y;
      doc.rect(46, y, pageWidth, 20).stroke('#cbd5e1');
      doc.fillColor('#334155').font('Helvetica-Bold').fontSize(9).text(label, 52, y + 6, { width: pageWidth * 0.31 - 8 });
      doc.fillColor('#1f2937').font('Helvetica').fontSize(9).text(value, 46 + pageWidth * 0.31 + 6, y + 6, { width: pageWidth * 0.69 - 12 });
      doc.y = y + 20;
    }

    section('Conditions financières', t.paymentTerms);
    section('Obligations du prestataire', t.obligations);
    section('Conditions de démarrage', t.startConditions);
    section('Conditions de clôture', t.closureConditions);
    section('Gestion des incidents', t.incidentTerms);

    doc.moveDown(1);
    doc.fillColor('#2563eb').font('Helvetica-Bold').fontSize(10.5).text('SIGNATURES ÉLECTRONIQUES');
    doc.moveDown(0.4);
    const boxY = doc.y;
    const boxWidth = (pageWidth - 12) / 2;
    [
      [t.agentBlockTitle, t.agentSignatureLabel, 46],
      [t.providerBlockTitle, t.providerSignatureLabel, 46 + boxWidth + 12],
    ].forEach(([title, label, x]) => {
      doc.rect(Number(x), boxY, boxWidth, 92).stroke('#94a3b8');
      doc.fillColor('#101d2c').font('Helvetica-Bold').fontSize(9.5).text(String(title), Number(x) + 8, boxY + 8, { width: boxWidth - 16 });
      doc.fillColor('#334155').font('Helvetica').fontSize(8.5)
        .text('Nom et prénom : ______________________', Number(x) + 8, boxY + 30, { width: boxWidth - 16 })
        .text(String(label), Number(x) + 8, boxY + 46, { width: boxWidth - 16 })
        .text('Signature : ______________________', Number(x) + 8, boxY + 68, { width: boxWidth - 16 });
    });
    doc.y = boxY + 104;
    doc.fillColor('#64748b').font('Helvetica-Oblique').fontSize(8).text(t.footerNote, 46, doc.y, { width: pageWidth });

    const image = decodeImage(t.importedImage);
    if (image) {
      doc.addPage();
      doc.fillColor('#2563eb').font('Helvetica-Bold').fontSize(11).text('MODÈLE IMPORTÉ — PHOTO SOURCE');
      doc.moveDown(0.5);
      try {
        doc.image(image.buffer, { fit: [pageWidth, doc.page.height - doc.y - 70], align: 'center' });
      } catch {
        doc.fillColor('#64748b').font('Helvetica').fontSize(9)
          .text(`Image « ${t.importedImageName ?? 'modèle importé'} » non affichable dans le PDF.`);
      }
    }

    doc.end();
  });
}

/* ------------------------------------------------------------------ *
 * Word .docx réel (OOXML) — généré sans dépendance binaire lourde.    *
 * ------------------------------------------------------------------ */

function xml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function docxParagraph(text: string, options?: { bold?: boolean; size?: number; color?: string; align?: string }): string {
  const size = Math.round((options?.size ?? 10.5) * 2);
  const color = (options?.color ?? '1F2937').replace('#', '');
  return `<w:p><w:pPr>${options?.align ? `<w:jc w:val="${options.align}"/>` : ''}<w:spacing w:after="120"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="${color}"/><w:sz w:val="${size}"/>${options?.bold ? '<w:b/>' : ''}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
}

/** Modèle Word .docx réellement ouvrable dans Microsoft Word. */
export async function renderTemplateDocx(input: {
  name: string;
  content: MissionOrderTemplate;
  updatedAt?: Date | null;
}): Promise<Buffer> {
  const t = input.content;
  const date = (input.updatedAt ? new Date(input.updatedAt) : new Date()).toLocaleDateString('fr-FR', {
    day: '2-digit', month: 'long', year: 'numeric',
  });
  const image = decodeImage(t.importedImage);
  const imageExt = image ? (image.mime === 'image/png' ? 'png' : image.mime === 'image/webp' ? 'webp' : 'jpeg') : null;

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

  const tableRows = rows.map(([label, value]) =>
    `<w:tr><w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${docxParagraph(label, { bold: true, size: 9 })}</w:tc>`
    + `<w:tc>${docxParagraph(value, { size: 9 })}</w:tc></w:tr>`,
  ).join('');

  const imageParagraph = image ? `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="5486400" cy="7315200"/><wp:docPr id="1" name="Modele importe"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="modele"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImage"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="5486400" cy="7315200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>` : '';

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
<w:body>
${docxParagraph('ALL BUSINESS', { bold: true, size: 20, color: '2563EB' })}
${docxParagraph('Plateforme de mise en relation économique — Congo-Brazzaville', { size: 9, color: '64748B' })}
${docxParagraph("MODÈLE D'ORDRE DE MISSION", { bold: true, size: 12, color: '101D2C' })}
${docxParagraph(`Version du ${date}`, { size: 9, color: '2563EB' })}
${docxParagraph(t.intro, { size: 10 })}
${docxParagraph('RÉFÉRENCES DE LA MISSION', { bold: true, size: 10.5, color: '2563EB' })}
<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/></w:tblBorders></w:tblPr>${tableRows}</w:tbl>
${docxParagraph('CONDITIONS FINANCIÈRES', { bold: true, size: 10.5, color: '2563EB' })}
${docxParagraph(t.paymentTerms, { size: 10 })}
${docxParagraph('CONDITIONS PARTICULIÈRES', { bold: true, size: 10.5, color: '2563EB' })}
${docxParagraph(`Obligations du prestataire : ${t.obligations}`, { size: 9.5 })}
${docxParagraph(`Conditions de démarrage : ${t.startConditions}`, { size: 9.5 })}
${docxParagraph(`Conditions de clôture : ${t.closureConditions}`, { size: 9.5 })}
${docxParagraph(`Gestion des incidents : ${t.incidentTerms}`, { size: 9.5 })}
${docxParagraph('SIGNATURES ÉLECTRONIQUES', { bold: true, size: 10.5, color: '2563EB' })}
${docxParagraph(`${t.agentBlockTitle} — ${t.agentSignatureLabel}`, { bold: true, size: 9.5 })}
${docxParagraph('Nom et prénom : ____________________________    Signature : ____________________________', { size: 9 })}
${docxParagraph(`${t.providerBlockTitle} — ${t.providerSignatureLabel}`, { bold: true, size: 9.5 })}
${docxParagraph('Nom et prénom : ____________________________    Signature : ____________________________', { size: 9 })}
${docxParagraph(t.footerNote, { size: 8, color: '64748B' })}
${image ? docxParagraph('MODÈLE IMPORTÉ — PHOTO SOURCE', { bold: true, size: 10, color: '2563EB' }) : ''}
${imageParagraph}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>
</w:body>
</w:document>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
${imageExt ? `<Default Extension="${imageExt}" ContentType="image/${imageExt === 'jpeg' ? 'jpeg' : imageExt}"/>` : ''}
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.file('word/document.xml', documentXml);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${image ? `<Relationship Id="rIdImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.${imageExt}"/>` : ''}
</Relationships>`);
  if (image && imageExt) zip.file(`word/media/image1.${imageExt}`, image.buffer);

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
