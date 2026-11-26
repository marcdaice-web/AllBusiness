// Ordre de mission ALL BUSINESS — PDF réel (scénario 3).
// Document A4 signé électroniquement, avec l'identité ALL BUSINESS, le numéro de
// mission, la description du travail, les parties, les conditions financières
// (montant, acompte, commission 5 → 30 %, net prestataire) et les conditions
// particulières. Aucune donnée n'est ressaisie dans le PDF : tout provient de la
// mission et de sa version d'ordre de mission enregistrée en base.
import PDFDocument from 'pdfkit';

const BLUE = '#101d2c';
const ACCENT = '#2563eb';
const SOFT = '#eef4ff';
const LINE = '#d8e2f0';
const MUTED = '#5b6b82';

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
  clientPhone?: string | null;
  clientEmail?: string | null;
  clientBusinessName?: string | null;
  providerPhone?: string | null;
  providerEmail?: string | null;
  providerBusinessName?: string | null;
  orders?: {
    version: number;
    content?: Record<string, any> | null;
    sentAt?: string | null;
    agentSignerName?: string | null;
    agentSignedAt?: string | null;
    providerSignerName?: string | null;
    providerSignedAt?: string | null;
  }[];
  schedules?: { kind: string; label?: string | null; amount: number; dueDate?: string | null }[];
  commission?: { ratePct: number; estimatedCommission: number; estimatedProviderNet: number };
}

export async function renderMissionOrderPdf(mission: MissionOrderDocument): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 46,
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
  const intro = String(content.intro ?? '').trim();
  const footerNote = String(content.footerNote ?? 'Document généré par ALL BUSINESS.').trim();
  const agentBlockTitle = String(content.agentBlockTitle ?? 'Agent du centre d’appel ALL BUSINESS');
  const agentSignatureLabel = String(content.agentSignatureLabel ?? 'Signature électronique de l’agent');
  const providerBlockTitle = String(content.providerBlockTitle ?? 'Prestataire');
  const providerSignatureLabel = String(content.providerSignatureLabel ?? 'Signature électronique du prestataire');
  const agentSigner = String(order?.agentSignerName ?? '').trim();
  const providerSigner = String(order?.providerSignerName ?? '').trim();

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const width = right - left;

  /* ---------------- En-tête ALL BUSINESS ---------------- */
  doc.rect(0, 0, doc.page.width, 116).fill(BLUE);
  doc.roundedRect(left, 28, 44, 44, 10).fill(ACCENT);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(17).text('AB', left + 10, 42, { width: 24, align: 'center' });
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(21).text('ALL BUSINESS', left + 58, 30);
  doc.fillColor('#bfdbfe').font('Helvetica').fontSize(9.5)
    .text('Plateforme de mise en relation économique — Congo-Brazzaville', left + 58, 58);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10)
    .text('ORDRE DE MISSION ÉLECTRONIQUE', left + 58, 78);

  /* ---------------- Bandeau de référence ---------------- */
  let y = 136;
  doc.roundedRect(left, y, width, 58, 10).fill(SOFT);
  doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(15).text(mission.publicId, left + 14, y + 11);
  doc.fillColor(MUTED).font('Helvetica').fontSize(9)
    .text(`Demande : ${mission.requestReference ?? '—'}`, left + 14, y + 34);
  doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(9)
    .text(`Émis le ${dateTimeFr(mission.createdAt)}`, right - 220, y + 12, { width: 206, align: 'right' });
  doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(9)
    .text(`STATUT : ${mission.status.replace(/_/g, ' ').toUpperCase()}`, right - 220, y + 34, { width: 206, align: 'right' });

  /* ---------------- Fonction de bloc ---------------- */
  const section = (title: string, rows: [string, string][]): void => {
    y = doc.y + 18;
    doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(10).text(title.toUpperCase(), left, y);
    y += 16;
    doc.moveTo(left, y).lineTo(right, y).lineWidth(0.7).strokeColor(LINE).stroke();
    y += 6;
    for (const [label, value] of rows) {
      const labelWidth = 142;
      const valueWidth = width - labelWidth;
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(9).text(label, left, y, { width: labelWidth });
      doc.fillColor('#1f2937').font('Helvetica').fontSize(9.5).text(value, left + labelWidth, y, { width: valueWidth });
      y = Math.max(doc.y, y + 14) + 5;
      if (y > doc.page.height - 120) {
        doc.addPage();
        y = doc.page.margins.top;
      }
    }
  };

  if (intro) {
    y = doc.y + 18;
    doc.fillColor(MUTED).font('Helvetica').fontSize(9.5).text(intro, left, y, { width, align: 'justify' });
  }

  section('Parties', [
    ['Client', clientName],
    ['Compte client', `${mission.clientPublicId ?? '—'}${mission.clientPhone ? ` · ${mission.clientPhone}` : ''}${mission.clientEmail ? ` · ${mission.clientEmail}` : ''}`],
    ['Prestataire', providerName],
    ['Compte prestataire', `${mission.providerPublicId ?? '—'}${mission.providerPhone ? ` · ${mission.providerPhone}` : ''}${mission.providerEmail ? ` · ${mission.providerEmail}` : ''}`],
  ]);

  section('Travail à effectuer', [
    ['Objet', jobTitle],
    ['Description', jobDescription],
    ['Lieu d’intervention', location],
    ["Dates prévues", `${dateFr(start)} → ${dateFr(end)}`],
  ]);

  section('Conditions financières', [
    ['Montant convenu', money(mission.amount)],
    ['Acompte requis', money(mission.depositAmount)],
    [`Commission ALL BUSINESS (${commissionRatePct} %)`, money(commissionAmount)],
    ['Net prestataire', money(providerNet)],
    ['Modalités de paiement', content.paymentTerms ?? 'Acompte à l’acceptation, solde après confirmation du client.'],
  ]);

  section('Conditions particulières', [
    ['Obligations', content.obligations ?? '—'],
    ['Conditions de démarrage', content.startConditions ?? '—'],
    ['Conditions de clôture', content.closureConditions ?? '—'],
    ['Gestion des incidents', content.incidentTerms ?? '—'],
  ]);

  /* ---------------- Signatures électroniques ---------------- */
  y = doc.y + 24;
  if (y > doc.page.height - 200) {
    doc.addPage();
    y = doc.page.margins.top;
  }
  doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(10)
    .text('SIGNATURES ÉLECTRONIQUES', left, y);
  y += 16;
  const gap = 12;
  const boxWidth = (width - gap) / 2;
  const boxHeight = 112;
  const block = (x: number, title: string, label: string, signer: string, signedAt: unknown) => {
    doc.roundedRect(x, y, boxWidth, boxHeight, 9).strokeColor(LINE).lineWidth(1).stroke();
    doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(9.5).text(title, x + 12, y + 10, { width: boxWidth - 24 });
    doc.fillColor(MUTED).font('Helvetica').fontSize(8.5)
      .text(signer ? `Nom et prénom : ${signer}` : 'Nom et prénom : ______________________', x + 12, y + 30, { width: boxWidth - 24 });
    doc.fillColor(MUTED).font('Helvetica').fontSize(8)
      .text(label, x + 12, y + 47, { width: boxWidth - 24 });
    if (signer) {
      doc.fillColor(ACCENT).font('Helvetica-Oblique').fontSize(16)
        .text(signer, x + 12, y + 65, { width: boxWidth - 24, align: 'center' });
      doc.fillColor(MUTED).font('Helvetica').fontSize(7.5)
        .text(`Signé électroniquement le ${dateTimeFr(signedAt)}`, x + 12, y + 92, { width: boxWidth - 24, align: 'center' });
    } else {
      doc.fillColor('#94a3b8').font('Helvetica-Oblique').fontSize(9)
        .text('En attente de signature', x + 12, y + 72, { width: boxWidth - 24, align: 'center' });
    }
  };
  block(left, agentBlockTitle, agentSignatureLabel, agentSigner, order?.agentSignedAt);
  block(left + boxWidth + gap, providerBlockTitle, providerSignatureLabel, providerSigner, order?.providerSignedAt);
  y += boxHeight + 12;
  doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(footerNote, left, y, { width, align: 'center' });

  /* ---------------- Pied de page ---------------- */
  const footerY = doc.page.height - 40;
  doc.fillColor(MUTED).font('Helvetica').fontSize(7.5)
    .text(
      `Document ${mission.publicId} · ${mission.requestReference ?? ''} · généré le ${dateTimeFr(new Date())} · `
      + 'ALL BUSINESS — toute reproduction non autorisée est interdite.',
      left, footerY, { width, align: 'center' },
    );

  doc.end();
  return done;
}
