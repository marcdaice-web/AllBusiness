// Ordre de mission ALL BUSINESS — PDF réel, strictement deux pages.
// Page 1 : parties et mission. Page 2 : conditions, montants et signatures
// dans la continuité graphique du modèle (importé ou ALL BUSINESS).
// Chaque page porte un pied de page « Document confidentiel ». Les noms des
// intervenants proviennent uniquement de la mission ; aucune signature n'est
// inventée. Une signature électronique est distinguée d'un nom matérialisé.
import PDFDocument from 'pdfkit';
import fs from 'node:fs';
import path from 'node:path';
import type { MissionOrderTemplate, TemplateZone } from './mission-template.service.js';

const BLUE = '#101d2c';
const ACCENT = '#2563eb';
const SOFT = '#eef4ff';
const LINE = '#d8e2f0';
const MUTED = '#5b6b82';
const INK = '#1f2937';

const money = (value: unknown): string =>
  `${new Intl.NumberFormat('fr-FR').format(Number(value ?? 0))} FCFA`;

const dateFr = (value: unknown): string => {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
};

const dateTimeFr = (value: unknown): string => {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
};

const personName = (first?: string | null, last?: string | null, business?: string | null): string =>
  business?.trim() || `${first ?? ''} ${last ?? ''}`.trim() || '—';

export interface MissionOrderDocument {
  publicId: string;
  title?: string | null;
  description?: string | null;
  location?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  amount: number;
  depositAmount: number;
  commissionRatePct: number;
  status: string;
  requestReference?: string | null;
  createdAt?: string | null;
  clientPublicId?: string | null;
  clientFirstName?: string | null;
  clientLastName?: string | null;
  providerPublicId?: string | null;
  providerFirstName?: string | null;
  providerLastName?: string | null;
  agentPublicId?: string | null;
  agentFirstName?: string | null;
  agentLastName?: string | null;
  clientPhone?: string | null;
  clientEmail?: string | null;
  clientBusinessName?: string | null;
  providerPhone?: string | null;
  providerEmail?: string | null;
  providerBusinessName?: string | null;
  /** Numéros officiels MTN Money / Airtel Money et instructions, gérés par la finance. */
  mtnMoneyNumber?: string | null;
  airtelMoneyNumber?: string | null;
  paymentInstructions?: string | null;
  /** Tracé de signature électronique de l'agent (workflow du dossier). */
  agentSignatureImage?: string | null;
  orders?: {
    version: number;
    content?: Record<string, any> | null;
    sentAt?: string | null;
    agentSignerName?: string | null;
    agentSignedAt?: string | null;
    providerSignerName?: string | null;
    providerSignedAt?: string | null;
    providerSignatureImage?: string | null;
    opsSignatureImage?: string | null;
    opsVerifiedAt?: string | null;
    opsSignerName?: string | null;
    opsSignedAt?: string | null;
    financeSubmittedAt?: string | null;
    financeValidatorName?: string | null;
    financeValidatedAt?: string | null;
    financeDecision?: string | null;
    financeReason?: string | null;
    returnedForCorrectionAt?: string | null;
    correctionReason?: string | null;
  }[];
  template?: MissionOrderTemplate | null;
  companyLogoPath?: string | null;
}

export async function renderMissionOrderPdf(mission: MissionOrderDocument): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 42,
    bufferPages: true,
    info: {
      Title: `Ordre de mission ${mission.publicId}`,
      Author: 'ALL BUSINESS',
      Subject: 'Ordre de mission électronique',
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const order = [...(mission.orders ?? [])].sort((a, b) => b.version - a.version)[0];
  const content = (order?.content ?? {}) as Record<string, any>;
  const commissionRatePct = Number(content.commissionRatePct ?? mission.commissionRatePct ?? 5);
  const commissionAmount = Math.floor((Number(mission.amount) * commissionRatePct) / 100);
  const providerNet = Number(mission.amount) - commissionAmount;
  const jobTitle = content.service?.title ?? mission.title ?? 'Prestation ALL BUSINESS';
  const jobDescription = content.service?.description ?? mission.description ?? '—';
  const location = content.location ?? mission.location ?? '—';
  const start = content.dates?.start ?? mission.startDate ?? null;
  const end = content.dates?.end ?? mission.endDate ?? null;
  const clientName = personName(mission.clientFirstName, mission.clientLastName, mission.clientBusinessName);
  const providerName = personName(mission.providerFirstName, mission.providerLastName, mission.providerBusinessName);
  const agentName = personName(mission.agentFirstName, mission.agentLastName);
  const intro = String(content.intro ?? '').trim();
  const footerNote = String(content.footerNote ?? 'Document généré par ALL BUSINESS.').trim();
  const agentSigner = String(order?.agentSignerName ?? '').trim();
  const providerSigner = String(order?.providerSignerName ?? '').trim();
  const opsSigner = String(order?.opsSignerName ?? '').trim();
  const financeValidator = String(order?.financeValidatorName ?? '').trim();
  const financeApproved = order?.financeDecision === 'approved';
  // Signatures réellement apposées : tracé électronique quand il existe,
  // sinon le nom et prénom saisis au moment de la signature.
  const agentSignatureImage = decodeSignatureImage(mission.agentSignatureImage);
  const providerSignatureImage = decodeSignatureImage(order?.providerSignatureImage);
  const opsSignatureImage = decodeSignatureImage(order?.opsSignatureImage);

  const signatureValue = (signer: string, at: unknown, fallback = '—'): string =>
    signer ? `${signer}\nSignature électronique · ${dateTimeFr(at)}` : fallback;

  const values: Record<string, string> = {
    title: jobTitle,
    reference: mission.publicId,
    client: clientName,
    provider: providerName,
    location,
    dates: `${dateFr(start)} → ${dateFr(end)}`,
    amount: money(mission.amount),
    deposit: money(mission.depositAmount),
    commission: `${money(commissionAmount)} (${commissionRatePct} %)`,
    paymentTerms: String(content.paymentTerms ?? ''),
    agentName: `Agent responsable : ${agentName}`,
    agentSignature: signatureValue(agentSigner, order?.agentSignedAt),
    providerSignature: signatureValue(providerSigner, order?.providerSignedAt),
    opsSignature: signatureValue(opsSigner, order?.opsSignedAt),
    financeSignature: financeApproved
      ? signatureValue(financeValidator || 'Responsable financier', order?.financeValidatedAt)
      : order?.financeDecision === 'rejected'
        ? 'Validation refusée par le responsable financier'
        : 'Validation financière attendue',
  };

  /* ---------------- Modèle importé : page 1 = modèle, page 2 = annexe ---------------- */
  const imported = mission.template;
  if (imported?.importedImage && (imported.importedZones?.length ?? 0) > 0) {
    const rendered = renderFromImportedTemplate(doc, mission, values, imported.importedZones ?? []);
    if (rendered) {
      // La page 1 est le modèle importé ; la page 2 est l'annexe opérationnelle.
      appendOrderAnnex(doc, mission, {
        clientName, providerName, agentName, jobTitle, jobDescription, location, start, end,
        commissionRatePct, commissionAmount, providerNet, content, intro, footerNote,
        agentSigner, providerSigner, opsSigner, financeValidator, order,
        agentSignatureImage, providerSignatureImage, opsSignatureImage,
      });
      addFooters(doc, mission);
      doc.end();
      return done;
    }
  }

  /* ---------------- Page 1 : parties et mission ---------------- */
  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const width = right - left;

  doc.rect(0, 0, doc.page.width, 104).fill(BLUE);
  const defaultLogoPath = path.resolve(process.cwd(), 'backend', 'assets', 'logo.jpg');
  const logoToUse = mission.companyLogoPath && fs.existsSync(mission.companyLogoPath)
    ? mission.companyLogoPath
    : (fs.existsSync(defaultLogoPath) ? defaultLogoPath : null);
  if (logoToUse) {
    try {
      doc.image(logoToUse, left + 6, 22, { fit: [50, 50], align: 'center', valign: 'center' });
    } catch {
      doc.roundedRect(left, 24, 42, 42, 10).fill(ACCENT);
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(16).text('AB', left + 10, 37, { width: 24, align: 'center' });
    }
  } else {
    doc.roundedRect(left, 24, 42, 42, 10).fill(ACCENT);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(16).text('AB', left + 10, 37, { width: 24, align: 'center' });
  }
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text('ALL BUSINESS', left + 56, 26);
  doc.fillColor('#bfdbfe').font('Helvetica').fontSize(9)
    .text('Plateforme de mise en relation économique — Congo-Brazzaville', left + 56, 52);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9.5)
    .text('ORDRE DE MISSION', left + 56, 72);

  let y = 120;
  doc.roundedRect(left, y, width, 50, 9).fill(SOFT);
  doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(14).text(mission.publicId, left + 12, y + 9);
  doc.fillColor(MUTED).font('Helvetica').fontSize(8.5)
    .text(`Demande ${mission.requestReference ?? '—'} · émise le ${dateTimeFr(mission.createdAt)}`, left + 12, y + 30);
  doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(8.5)
    .text('DOCUMENT CONFIDENTIEL', right - 170, y + 19, { width: 158, align: 'right' });

  y = 184;
  const heading = (title: string): void => {
    doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(9.5).text(title.toUpperCase(), left, y);
    y += 13;
    doc.moveTo(left, y).lineTo(right, y).lineWidth(0.7).strokeColor(LINE).stroke();
    y += 5;
  };

  const clip = (value: string): string =>
    value.length > 300 ? `${value.slice(0, 297).trimEnd()}…` : value;

  const table = (title: string, rows: [string, string][]): void => {
    heading(title);
    const labelW = 132;
    for (const [label, rawValue] of rows) {
      const value = clip(rawValue || '—');
      const textHeight = doc.font('Helvetica').fontSize(9).heightOfString(value, { width: width - labelW - 16 });
      const rowH = Math.max(18, textHeight + 8);
      doc.rect(left, y, width, rowH).fill(y % 2 === 0 ? '#ffffff' : '#fafcff').strokeColor(LINE).lineWidth(0.4).stroke();
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8.3).text(label, left + 8, y + 5, { width: labelW - 12 });
      doc.fillColor(INK).font('Helvetica').fontSize(9).text(value, left + labelW, y + 5, { width: width - labelW - 12 });
      y += rowH;
    }
    y += 10;
  };

  if (intro) {
    doc.fillColor(MUTED).font('Helvetica').fontSize(8.8).text(intro, left, y, { width, align: 'justify' });
    y = doc.y + 10;
  }

  table('Parties', [
    ['Client', clientName],
    ['Compte client', [mission.clientPublicId, mission.clientPhone, mission.clientEmail].filter(Boolean).join(' · ') || '—'],
    ['Prestataire', providerName],
    ['Compte prestataire', [mission.providerPublicId, mission.providerPhone, mission.providerEmail].filter(Boolean).join(' · ') || '—'],
    ['Agent responsable', agentName],
  ]);

  table('Mission', [
    ['Objet', jobTitle],
    ['Description', jobDescription],
    ['Lieu', location],
    ['Dates prévues', `${dateFr(start)} → ${dateFr(end)}`],
  ]);

  table('Conditions de la mission', [
    ['Conditions de démarrage', String(content.startConditions ?? 'Acompte confirmé et ordre signé.')],
    ['Obligations', String(content.obligations ?? 'Exécuter la prestation avec diligence et fournir les preuves.')],
    ['Modalités de paiement', String(content.paymentTerms ?? 'Acompte puis solde après confirmation.')],
    ['Clôture', String(content.closureConditions ?? 'Confirmation du client ou délai de confirmation écoulé.')],
    ['Incidents', String(content.incidentTerms ?? 'Signaler tout incident depuis cet espace.')],
  ]);

  table('Conditions financières', [
    ['Montant convenu', money(mission.amount)],
    ['Acompte requis', money(mission.depositAmount)],
    [`Commission ALL BUSINESS (${commissionRatePct} %)`, money(commissionAmount)],
    ['Net prestataire', money(providerNet)],
    ['Numéro officiel MTN Money', String(mission.mtnMoneyNumber ?? '—')],
    ['Numéro officiel Airtel Money', String(mission.airtelMoneyNumber ?? '—')],
    ['Instructions de paiement', String(mission.paymentInstructions ?? '—')],
  ]);

  doc.fillColor(MUTED).font('Helvetica').fontSize(8)
    .text('ALL BUSINESS – DOCUMENT CONFIDENTIEL. Toute reproduction ou divulgation non autorisée est interdite.', left, y + 4, { width });

  /* ---------------- Page 2 : signatures uniquement ---------------- */
  doc.addPage();
  y = 42;
  doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(13).text('ALL BUSINESS – SIGNATURES', left, y);
  doc.fillColor(MUTED).font('Helvetica').fontSize(8)
    .text(`${mission.publicId} · ${mission.requestReference ?? '—'} · ${clientName}`, left, y + 18);
  y += 40;

  doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(9.5).text('CIRCUIT DE SIGNATURE', left, y);
  y += 16;
  const boxW = width;
  const boxH = 145;
  const blocks: {
    title: string;
    functionLabel: string;
    identity: string;
    signer: string;
    at: unknown;
    image: Buffer | null;
  }[] = [
    { title: '1. Agent du centre d’appel', functionLabel: 'Agent du centre d’appel — qualification et transmission du dossier', identity: agentSigner || agentName, signer: agentSigner, at: order?.agentSignedAt, image: agentSignatureImage },
    { title: '2. Prestataire', functionLabel: 'Prestataire chargé de l’exécution de la mission', identity: providerSigner || providerName, signer: providerSigner, at: order?.providerSignedAt, image: providerSignatureImage },
    { title: '3. Responsable des opérations', functionLabel: 'Responsable des opérations — affectation et validation opérationnelle', identity: opsSigner, signer: opsSigner, at: order?.opsSignedAt, image: opsSignatureImage },
    { title: '4. Responsable financier', functionLabel: 'Responsable financier — contrôle et validation financière', identity: financeValidator || 'Responsable financier', signer: financeApproved ? financeValidator : '', at: order?.financeValidatedAt, image: null },
  ];
  const splitName = (value: string): [string, string] => {
    const parts = value.trim().split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return [parts[0] ?? '—', '—'];
    return [parts[0], parts.slice(1).join(' ')];
  };
  for (const block of blocks) {
    const [firstName, lastName] = splitName(block.identity);
    doc.roundedRect(left, y, boxW, boxH, 7).strokeColor(LINE).lineWidth(0.8).stroke();
    doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(9).text(block.title, left + 9, y + 8, { width: boxW - 18 });
    doc.fillColor(MUTED).font('Helvetica').fontSize(8)
      .text(`Nom : ${lastName}`, left + 9, y + 26, { width: boxW - 18 });
    doc.fillColor(MUTED).font('Helvetica').fontSize(8)
      .text(`Prénom : ${firstName}`, left + 9, y + 38, { width: boxW - 18 });
    doc.fillColor(MUTED).font('Helvetica').fontSize(8)
      .text(`Fonction : ${block.functionLabel}`, left + 9, y + 50, { width: boxW - 18 });
    doc.fillColor(MUTED).font('Helvetica').fontSize(8)
      .text(`Date : ${dateTimeFr(block.at)}`, left + 9, y + 62, { width: boxW - 18 });
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.6)
      .text('Signature du signataire', left + 9, y + 77, { width: boxW - 18 });
    doc.moveTo(left + 9, y + 132).lineTo(left + boxW - 9, y + 132).lineWidth(0.5).strokeColor(LINE).stroke();
    if (block.image) {
      // Tracé électronique réellement enregistré.
      try {
        doc.image(block.image, left + 9, y + 87, { fit: [boxW - 18, 38], align: 'center', valign: 'center' });
      } catch {
        /* image illisible : le nom reste affiché ci-dessous */
      }
      if (block.signer) {
        doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(8)
          .text(block.signer, left + 9, y + 118, { width: boxW - 18, align: 'center' });
      }
    } else if (block.signer) {
      // Signature nominative : nom et prénom exactement comme saisis, à la
      // taille de police prévue par le modèle.
      doc.fillColor(ACCENT).font('Helvetica-Oblique').fontSize(12)
        .text(block.signer, left + 9, y + 99, { width: boxW - 18, align: 'center' });
    } else {
      doc.fillColor(MUTED).font('Helvetica-Oblique').fontSize(8)
        .text('Signature à matérialiser', left + 9, y + 101, { width: boxW - 18, align: 'center' });
    }
    y += boxH + 8;
  }

  doc.fillColor(MUTED).font('Helvetica').fontSize(7.4).text(footerNote, left, y, { width, align: 'center' });

  addFooters(doc, mission);
  doc.end();
  return done;
}

/* ------------------------------------------------------------------ */
/* Pied de page sur chacune des deux pages                             */
/* ------------------------------------------------------------------ */

function addFooters(doc: PDFKit.PDFDocument, mission: MissionOrderDocument): void {
  const range = doc.bufferedPageRange();
  const savedBottom = doc.page.margins.bottom;
  for (let index = 0; index < 2; index += 1) {
    // Le document est construit avec exactement deux pages ; on reste borné
    // même si un contenu exceptionnel a créé une page supplémentaire.
    if (index >= range.count) break;
    doc.switchToPage(range.start + index);
    doc.page.margins.bottom = 0;
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const footerY = doc.page.height - 32;
    doc.moveTo(left, footerY - 6).lineTo(left + width, footerY - 6).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.fillColor(MUTED).font('Helvetica').fontSize(6.8).text(
      `Document confidentiel · ALL BUSINESS · Demande ${mission.requestReference ?? '—'} · Mission ${mission.publicId} · Page ${index + 1} / 2`,
      left,
      footerY,
      { width, align: 'center', lineBreak: false },
    );
  }
  doc.page.margins.bottom = savedBottom;
}

/* ------------------------------------------------------------------ */
/* Modèle importé : image de fond + valeurs dans les zones reconnues   */
/* ------------------------------------------------------------------ */

/** Décode un tracé de signature (data URL PNG/JPEG/WebP) pour le PDF. */
function decodeSignatureImage(dataUrl: string | null | undefined): Buffer | null {
  if (!dataUrl) return null;
  const match = /^data:image\/(?:png|jpe?g|webp);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  try {
    return Buffer.from(match[1], 'base64');
  } catch {
    return null;
  }
}

function decodeTemplateImage(dataUrl: string): Buffer | null {
  const match = /^data:image\/(?:png|jpe?g|webp);base64,(.+)$/i.exec(dataUrl);
  if (!match) return null;
  try {
    return Buffer.from(match[1], 'base64');
  } catch {
    return null;
  }
}

function renderFromImportedTemplate(
  doc: PDFKit.PDFDocument,
  mission: MissionOrderDocument,
  values: Record<string, string>,
  zones: TemplateZone[],
): boolean {
  const image = decodeTemplateImage(String(mission.template?.importedImage ?? ''));
  if (!image) return false;

  const pageW = doc.page.width;
  const pageH = doc.page.height;
  doc.rect(0, 0, pageW, pageH).fill('#ffffff');

  const naturalW = Number(mission.template?.importedWidth) || 0;
  const naturalH = Number(mission.template?.importedHeight) || 0;
  const ratio = naturalW > 0 && naturalH > 0 ? naturalW / naturalH : 210 / 297;
  let drawW = pageW;
  let drawH = drawW / ratio;
  if (drawH > pageH) {
    drawH = pageH;
    drawW = drawH * ratio;
  }
  const drawX = (pageW - drawW) / 2;
  const drawY = (pageH - drawH) / 2;
  try {
    doc.image(image, drawX, drawY, { width: drawW, height: drawH });
  } catch {
    return false;
  }

  const placed = new Set<string>();
  for (const zone of zones) {
    const value = values[zone.key];
    if (!value) continue;
    placed.add(zone.key);
    const scale = drawW / 595;
    const size = Math.max(6, Math.round(zone.size * scale * 10) / 10);
    const x = drawX + zone.x * drawW;
    const y = drawY + zone.y * drawH;
    const width = zone.width * drawW;
    doc.fillColor('#13233a').font('Helvetica').fontSize(size);
    doc.text(value, x, y, { width, align: zone.align, lineGap: 1 });
  }
  // Anciens modèles sans rubrique agent : l'identité de l'agent reste affichée
  // au-dessus des signatures, sans inventer d'emplacement dans l'image.
  if (!placed.has('agentName') && values.agentName) {
    doc.fillColor('#13233a').font('Helvetica').fontSize(8)
      .text(values.agentName, drawX + drawW * 0.1, drawY + drawH * 0.72, { width: drawW * 0.8 });
  }
  return true;
}

function appendOrderAnnex(
  doc: PDFKit.PDFDocument,
  mission: MissionOrderDocument,
  data: {
    clientName: string;
    providerName: string;
    agentName: string;
    jobTitle: string;
    jobDescription: string;
    location: string;
    start: unknown;
    end: unknown;
    commissionRatePct: number;
    commissionAmount: number;
    providerNet: number;
    content: Record<string, any>;
    intro: string;
    footerNote: string;
    agentSigner: string;
    providerSigner: string;
    opsSigner: string;
    financeValidator: string;
    agentSignatureImage: Buffer | null;
    providerSignatureImage: Buffer | null;
    opsSignatureImage: Buffer | null;
    order?: {
      agentSignedAt?: string | null;
      providerSignedAt?: string | null;
      opsSignedAt?: string | null;
      financeValidatedAt?: string | null;
      financeDecision?: string | null;
      financeReason?: string | null;
      returnedForCorrectionAt?: string | null;
      correctionReason?: string | null;
    } | null;
  },
): void {
  doc.addPage({ size: 'A4', margin: 42 });
  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const width = right - left;
  let y = doc.page.margins.top;

  // Page 2 : même charte que le modèle importé (fond blanc, filets fins,
  // typographie identique), sans bandeau ni titre d’annexe séparée.
  doc.moveTo(left, y).lineTo(right, y).lineWidth(1.4).strokeColor(ACCENT).stroke();
  y += 12;
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(15).text('ORDRE DE MISSION', left, y, { width });
  doc.fillColor(MUTED).font('Helvetica').fontSize(8.5)
    .text(`${mission.publicId} · ${mission.requestReference ?? '—'} · ${data.clientName}`, left, y + 20, { width: width - 150 });
  doc.fillColor(MUTED).font('Helvetica').fontSize(8.5)
    .text('Conditions et signatures', right - 150, y + 2, { width: 150, align: 'right' });
  y += 40;
  doc.moveTo(left, y).lineTo(right, y).lineWidth(0.7).strokeColor(LINE).stroke();
  y += 14;

  const section = (title: string, rows: [string, string][]): void => {
    doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(9).text(title.toUpperCase(), left, y);
    y += 13;
    doc.moveTo(left, y).lineTo(right, y).lineWidth(0.5).strokeColor(LINE).stroke();
    y += 4;
    const labelW = 118;
    for (const [label, rawValue] of rows) {
      const value = rawValue.length > 280 ? `${rawValue.slice(0, 277).trimEnd()}…` : rawValue;
      const textHeight = doc.font('Helvetica').fontSize(8.3).heightOfString(value || '—', { width: width - labelW - 8 });
      const rowH = Math.max(14, Math.min(40, textHeight + 4));
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7.7).text(label, left, y + 2, { width: labelW - 6 });
      doc.fillColor(INK).font('Helvetica').fontSize(8.3).text(value || '—', left + labelW, y + 2, { width: width - labelW, height: 36, ellipsis: true });
      y += rowH;
    }
    y += 7;
  };

  section('Parties et mission', [
    ['Client', data.clientName],
    ['Prestataire', data.providerName],
    ['Agent responsable', data.agentName],
    ['Objet', data.jobTitle],
    ['Description', data.jobDescription],
    ['Lieu', data.location],
    ['Dates', `${dateFr(data.start)} → ${dateFr(data.end)}`],
  ]);
  section('Conditions financières', [
    ['Montant convenu', money(mission.amount)],
    ['Acompte requis', money(mission.depositAmount)],
    [`Commission (${data.commissionRatePct} %)`, money(data.commissionAmount)],
    ['Net prestataire', money(data.providerNet)],
    ['Numéro officiel MTN Money', String(mission.mtnMoneyNumber ?? '—')],
    ['Numéro officiel Airtel Money', String(mission.airtelMoneyNumber ?? '—')],
    ['Instructions de paiement', String(mission.paymentInstructions ?? '—')],
    ['Modalités', String(data.content.paymentTerms ?? '—')],
    ['Obligations', String(data.content.obligations ?? '—')],
    ['Démarrage', String(data.content.startConditions ?? '—')],
    ['Clôture', String(data.content.closureConditions ?? '—')],
    ['Incidents', String(data.content.incidentTerms ?? '—')],
  ]);

  doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(9).text('SIGNATURES ET VALIDATIONS', left, y);
  y += 14;
  const rows: [string, string, string, unknown, Buffer | null][] = [
    ['Agent du centre d\u2019appel', data.agentSigner || data.agentName, data.agentSigner, data.order?.agentSignedAt, data.agentSignatureImage],
    ['Prestataire', data.providerSigner || data.providerName, data.providerSigner, data.order?.providerSignedAt, data.providerSignatureImage],
    ['Responsable des opérations', data.opsSigner, data.opsSigner, data.order?.opsSignedAt, data.opsSignatureImage],
    ['Responsable financier', data.financeValidator || 'Responsable financier', data.order?.financeDecision === 'approved' ? data.financeValidator : '', data.order?.financeValidatedAt, null],
  ];
  for (const [label, identity, signer, at, image] of rows) {
    const rowHeight = image ? 34 : 17;
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7.8).text(label, left, y, { width: 140 });
    doc.fillColor(INK).font('Helvetica').fontSize(8.2)
      .text(identity || '—', left + 144, y, { width: 120 });
    doc.fillColor(signer ? ACCENT : MUTED).font(signer ? 'Helvetica-Oblique' : 'Helvetica').fontSize(8)
      .text(signer ? `${signer} · signature électronique ${dateTimeFr(at)}` : 'Signature à matérialiser', left + 270, y, { width: width - 270 });
    if (image) {
      try {
        doc.image(image, left + 270, y + 11, { fit: [92, 20] });
      } catch {
        /* le nom reste affiché au-dessus */
      }
    }
    y += rowHeight;
  }

  y += 4;
  if (data.order?.returnedForCorrectionAt) {
    doc.fillColor('#b45309').font('Helvetica-Bold').fontSize(8)
      .text(`Retour pour correction : ${data.order.correctionReason ?? '—'}`, left, y, { width });
    y += 13;
  }
  if (data.order?.financeDecision === 'rejected') {
    doc.fillColor('#b91c1c').font('Helvetica-Bold').fontSize(8)
      .text(`Validation financière refusée : ${data.order.financeReason ?? '—'}`, left, y, { width });
    y += 13;
  }
  doc.fillColor(MUTED).font('Helvetica').fontSize(7.2)
    .text(data.intro || data.footerNote, left, y + 4, { width, align: 'justify' });
}
