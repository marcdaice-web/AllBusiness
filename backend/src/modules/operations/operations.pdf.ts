// Journal des opérations — document PDF professionnel et paginé.
// Le nombre de pages suit réellement le volume d'opérations : une synthèse en
// tête, puis des fiches détaillées (action en français, date, heure, référence
// et contexte). Chaque page porte son numéro et le total de pages.
import PDFDocument from 'pdfkit';

export type OperationKind = 'validation' | 'suivi' | 'envoi' | 'autre';

export interface OperationsPdfEntry {
  action: string;
  description: string;
  reference: string;
  date: string;
  time: string;
  kind: OperationKind;
}

export interface OperationsPdfInput {
  ownerName: string;
  ownerRole: string;
  period: string;
  filterLabel: string;
  entries: OperationsPdfEntry[];
}

const NAVY = '#101d2c';
const BLUE = '#2563eb';
const BLUE_LIGHT = '#dbeafe';
const SLATE = '#475569';
const MUTED = '#64748b';
const LINE = '#dbe3ee';
const LIGHT = '#f4f7fb';
const GREEN = '#047857';
const AMBER = '#b45309';
const GREY = '#334155';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 40;
const CONTENT_W = PAGE_W - M * 2;
const HEADER_H = 62;
const BODY_TOP = HEADER_H + 22;
const BODY_BOTTOM = PAGE_H - 56;

const KIND_META: Record<OperationKind, { label: string; color: string; soft: string }> = {
  validation: { label: 'Validation', color: GREEN, soft: '#ecfdf5' },
  suivi: { label: 'Suivi', color: AMBER, soft: '#fffbeb' },
  envoi: { label: 'Transmission', color: BLUE, soft: '#eff6ff' },
  autre: { label: 'Autre', color: GREY, soft: '#f1f5f9' },
};

function frenchMonth(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return period;
  const months = [
    'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
    'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
  ];
  const month = months[Number(match[2]) - 1] ?? match[2];
  return `${month} ${match[1]}`;
}

function frenchDay(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatPeriod(mode: 'day' | 'month' | 'all', date?: string, month?: string): string {
  if (mode === 'day') return `Journée du ${frenchDay(date ?? '')}`;
  if (mode === 'month') return `Mois de ${frenchMonth(month ?? '')}`;
  return 'Toutes les opérations enregistrées';
}

export async function renderOperationsPdf(input: OperationsPdfInput): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    bufferPages: true,
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const counts: Record<OperationKind, number> = { validation: 0, suivi: 0, envoi: 0, autre: 0 };
  for (const entry of input.entries) counts[entry.kind] += 1;

  let y = BODY_TOP;
  let detailStarted = false;

  const drawHeader = () => {
    doc.rect(0, 0, PAGE_W, HEADER_H).fill(NAVY);
    doc.rect(0, HEADER_H, PAGE_W, 3).fill(BLUE);
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#93c5fd').text('ALL BUSINESS', M, 15);
    doc.font('Helvetica-Bold').fontSize(15).fillColor('#ffffff')
      .text('Journal des opérations', M, 28, { width: CONTENT_W - 180 });
    doc.font('Helvetica').fontSize(8).fillColor('#bfdbfe')
      .text('Traçabilité des actions — document confidentiel', PAGE_W - M - 175, 36, {
        width: 175,
        align: 'right',
      });
  };

  const newPage = () => {
    doc.addPage();
    drawHeader();
    y = BODY_TOP;
    if (detailStarted) {
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(MUTED)
        .text('DÉTAIL DES OPÉRATIONS (SUITE)', M, y, { width: CONTENT_W });
      y += 18;
    }
  };

  const ensure = (height: number) => {
    if (y + height > BODY_BOTTOM) newPage();
  };

  const sectionTitle = (label: string, hint?: string) => {
    ensure(26);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(NAVY).text(label, M, y, { width: CONTENT_W });
    if (hint) {
      doc.font('Helvetica').fontSize(7.8).fillColor(MUTED)
        .text(hint, M, y + 1, { width: CONTENT_W, align: 'right' });
    }
    y += 16;
    doc.rect(M, y, CONTENT_W, 1.4).fill(BLUE);
    y += 10;
  };

  drawHeader();

  /* ------------------------------ Synthèse ------------------------------ */
  const infoH = 66;
  doc.roundedRect(M, y, CONTENT_W, infoH, 6).fill(LIGHT);
  doc.roundedRect(M, y, 4, infoH, 2).fill(BLUE);
  doc.font('Helvetica-Bold').fontSize(11.5).fillColor(NAVY)
    .text(input.ownerName, M + 16, y + 12, { width: CONTENT_W - 32 });
  doc.font('Helvetica').fontSize(8.2).fillColor(SLATE)
    .text(input.ownerRole, M + 16, y + 29, { width: CONTENT_W - 32 });
  doc.font('Helvetica').fontSize(8.2).fillColor(SLATE)
    .text(`${input.period}  ·  ${input.filterLabel}`, M + 16, y + 42, { width: CONTENT_W - 32 });
  doc.font('Helvetica').fontSize(7.4).fillColor(MUTED)
    .text(`Édité le ${new Date().toLocaleString('fr-FR')}`, M + 16, y + 54, { width: CONTENT_W - 32 });
  doc.font('Helvetica-Bold').fontSize(24).fillColor(NAVY)
    .text(String(input.entries.length), PAGE_W - M - 110, y + 10, { width: 94, align: 'right' });
  doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
    .text('opération(s) tracée(s)', PAGE_W - M - 150, y + 39, { width: 134, align: 'right' });
  y += infoH + 18;

  const tiles: { label: string; value: number; color: string; soft: string }[] = [
    { label: 'Validations', value: counts.validation, color: GREEN, soft: '#ecfdf5' },
    { label: 'Suivi', value: counts.suivi, color: AMBER, soft: '#fffbeb' },
    { label: 'Transmissions', value: counts.envoi, color: BLUE, soft: '#eff6ff' },
    { label: 'Autres actions', value: counts.autre, color: GREY, soft: '#f1f5f9' },
  ];
  const gap = 8;
  const tileW = (CONTENT_W - gap * 3) / 4;
  tiles.forEach((tile, index) => {
    const x = M + index * (tileW + gap);
    doc.roundedRect(x, y, tileW, 52, 5).fill(tile.soft);
    doc.roundedRect(x, y, tileW, 3, 1.5).fill(tile.color);
    doc.font('Helvetica-Bold').fontSize(19).fillColor(tile.color)
      .text(String(tile.value), x + 11, y + 11, { width: tileW - 22 });
    doc.font('Helvetica').fontSize(7.6).fillColor(SLATE)
      .text(tile.label.toUpperCase(), x + 11, y + 36, { width: tileW - 22 });
  });
  y += 52 + 16;

  doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(
    'Ce journal est strictement personnel : il retrace les actions réalisées avec votre compte, avec leur date, leur heure et leur référence. Les libellés sont présentés en français et aucune donnée technique interne n’est exposée.',
    M,
    y,
    { width: CONTENT_W, lineGap: 2 },
  );
  y += doc.heightOfString(
    'Ce journal est strictement personnel : il retrace les actions réalisées avec votre compte, avec leur date, leur heure et leur référence. Les libellés sont présentés en français et aucune donnée technique interne n’est exposée.',
    { width: CONTENT_W, lineGap: 2 },
  ) + 20;

  /* ------------------------------- Détail ------------------------------- */
  sectionTitle('Détail des opérations', `${input.entries.length} entrée(s)`);
  detailStarted = true;

  if (input.entries.length === 0) {
    const boxH = 90;
    ensure(boxH);
    doc.roundedRect(M, y, CONTENT_W, boxH, 6).fill(LIGHT);
    doc.font('Helvetica-Bold').fontSize(10).fillColor(NAVY)
      .text('Aucune opération pour cette période', M + 16, y + 22, { width: CONTENT_W - 32 });
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED)
      .text('Les actions réalisées apparaîtront ici avec leur traçabilité complète.', M + 16, y + 40, {
        width: CONTENT_W - 32,
      });
    y += boxH;
  }

  let lastDate = '';
  for (const entry of input.entries) {
    if (entry.date !== lastDate) {
      ensure(30);
      if (lastDate !== '') y += 6;
      doc.roundedRect(M, y, 86, 16, 8).fill(NAVY);
      doc.font('Helvetica-Bold').fontSize(7.6).fillColor('#ffffff')
        .text(entry.date, M + 8, y + 4.5, { width: 70, align: 'center' });
      doc.moveTo(M + 96, y + 8).lineTo(PAGE_W - M, y + 8).lineWidth(0.6).strokeColor(LINE).stroke();
      y += 25;
      lastDate = entry.date;
    }

    const meta = KIND_META[entry.kind];
    const descWidth = CONTENT_W - 34;
    const hasDescription = entry.description.trim() !== '' && entry.description.trim() !== entry.action.trim();
    const descHeight = hasDescription
      ? doc.font('Helvetica').fontSize(8.2).heightOfString(entry.description, {
          width: descWidth,
          lineGap: 1,
        })
      : 0;
    const cardH = 26 + descHeight + (hasDescription ? 4 : 0) + 12;

    ensure(cardH + 6);
    const cardY = y;
    doc.roundedRect(M, cardY, CONTENT_W, cardH, 4).fill('#ffffff');
    doc.roundedRect(M, cardY, 3, cardH, 1.5).fill(meta.color);
    doc.roundedRect(M + 12, cardY + 9, 58, 14, 7).fill(meta.soft);
    doc.font('Helvetica-Bold').fontSize(6.8).fillColor(meta.color)
      .text(meta.label.toUpperCase(), M + 12, cardY + 12.5, { width: 58, align: 'center' });

    doc.font('Helvetica-Bold').fontSize(9.6).fillColor(NAVY)
      .text(entry.action, M + 78, cardY + 8, { width: CONTENT_W - 210, ellipsis: true });
    doc.font('Helvetica-Bold').fontSize(8).fillColor(SLATE)
      .text(entry.time, PAGE_W - M - 120, cardY + 8, { width: 50, align: 'right' });
    if (entry.reference) {
      doc.font('Helvetica').fontSize(7.2).fillColor(MUTED)
        .text(`Réf. ${entry.reference}`, PAGE_W - M - 150, cardY + 20, { width: 150, align: 'right' });
    }

    if (hasDescription) {
      doc.font('Helvetica').fontSize(8.2).fillColor(SLATE)
        .text(entry.description, M + 78, cardY + 24, { width: descWidth - 70, lineGap: 1 });
    }

    doc.moveTo(M + 12, cardY + cardH).lineTo(PAGE_W - M - 12, cardY + cardH)
      .lineWidth(0.4).strokeColor(LINE).stroke();
    y = cardY + cardH + 6;
  }

  if (input.entries.length > 0) {
    ensure(24);
    doc.font('Helvetica').fontSize(7.4).fillColor(MUTED).text(
      'Fin du journal — les opérations sont conservées et ne peuvent pas être modifiées depuis ce document.',
      M,
      y + 4,
      { width: CONTENT_W, align: 'center' },
    );
  }

  /* ---------------------- Pieds de page numérotés ---------------------- */
  const range = doc.bufferedPageRange();
  const total = range.count;
  for (let index = 0; index < total; index += 1) {
    doc.switchToPage(range.start + index);
    doc.moveTo(M, PAGE_H - 42).lineTo(PAGE_W - M, PAGE_H - 42)
      .lineWidth(0.6).strokeColor(LINE).stroke();
    doc.font('Helvetica').fontSize(7.2).fillColor(MUTED)
      .text('ALL BUSINESS  ·  Journal des opérations  ·  Document confidentiel', M, PAGE_H - 32, {
        width: CONTENT_W - 90,
      });
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(SLATE)
      .text(`Page ${index + 1} / ${total}`, PAGE_W - M - 90, PAGE_H - 32, {
        width: 90,
        align: 'right',
      });
  }

  doc.end();
  return done;
}
