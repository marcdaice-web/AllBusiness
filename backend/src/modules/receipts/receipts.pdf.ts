// Rendu PDF réel d'un reçu (§11) — pdfkit, police intégrée Helvetica, format A4.
// Le contenu rendu est le JSON émis au moment de la transaction (traçabilité totale).
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { env } from '../../config/env.js';
import type { ReceiptRow } from './receipts.service.js';

const TYPE_LABELS: Record<string, string> = {
  VAL: 'Validation de mission',
  OM: 'Ordre de mission',
  PAY: 'Paiement / Reversement',
  BNK: 'Opération bancaire',
  JRN: 'Entrée comptable',
};

const FIELD_LABELS: Record<string, string> = {
  missionReference: 'Mission',
  requestReference: 'Demande',
  service: 'Prestation',
  location: 'Lieu',
  amount: 'Montant',
  currency: 'Devise',
  depositAmount: 'Acompte requis',
  commissionRatePct: 'Commission (%)',
  client: 'Client',
  provider: 'Prestataire',
  method: 'Moyen de paiement',
  externalReference: 'Référence externe',
  paymentReference: 'Paiement',
  issuedAt: 'Émis le',
  kind: 'Nature',
  payoutReference: 'Reversement',
  commissionRetained: 'Commission retenue',
  netPaid: 'Montant net versé',
  refundReference: 'Remboursement',
  originalPayment: "Paiement d'origine",
  commissionReversed: 'Commission reversée',
  transferReference: 'Transfert',
  operation: 'Opération',
  from: 'Compte source',
  to: 'Compte destination',
  motif: 'Motif',
  executedBy: 'Exécuté par',
  confirmationMode: 'Mode de confirmation',
  confirmedBy: 'Confirmé par',
};

const FIELD_UNITS: Record<string, 'money' | 'raw'> = {
  amount: 'money',
  depositAmount: 'money',
  commissionRetained: 'money',
  netPaid: 'money',
  commissionReversed: 'money',
};

function formatValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (FIELD_UNITS[field] === 'money' && typeof value === 'number') {
    return `${new Intl.NumberFormat('fr-FR').format(value)} FCFA`;
  }
  return String(value);
}

function fmtDate(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Génère le PDF du reçu ; résout un Buffer binaire prêt à être envoyé. */
export async function renderReceiptPdf(receipt: ReceiptRow): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 50,
    info: { Title: `Reçu ${receipt.reference}`, Author: 'ALL BUSINESS' },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  // En-tête.
  doc.font('Helvetica-Bold').fontSize(18).fillColor('#101d2c').text('ALL BUSINESS', { align: 'left' });
  doc.font('Helvetica').fontSize(9).fillColor('#555555')
    .text("Justificatif officiel — vérifiable publiquement via l'endpoint de vérification des reçus", { align: 'left' });
  doc.moveDown();

  // Bandeau de statut.
  const isModel = Boolean(receipt.is_model);
  const isCancelled = !isModel && receipt.status !== 'issued';
  doc
    .font('Helvetica-Bold')
    .rect(0, doc.y - 10, doc.page.width, 26)
    .fill(isModel ? '#1e40af' : isCancelled ? '#b91c1c' : '#15803d');
  doc.fillColor('#ffffff').fontSize(11).text(
    isModel
      ? '  MODÈLE DE REÇU — document de démonstration, sans valeur comptable'
      : isCancelled
        ? `  REÇU ANNULÉ / REMPLACÉ — statut : ${receipt.status}`
        : '  REÇU ÉMIS',
    { baseline: 'middle' },
  );
  doc.moveDown(1.5);

  // Métadonnées.
  doc.fillColor('#1a1a1a').font('Helvetica-Bold').fontSize(12).text(TYPE_LABELS[receipt.type] ?? receipt.type);
  doc.moveDown(0.4);

  const paymentStatusLabel = (value?: string | null): string => {
    const labels: Record<string, string> = {
      issued: 'Payé',
      confirmed: 'Payé',
      reconciled: 'Payé',
      pending: 'En attente',
      initiated: 'En attente',
      cancelled: 'Échoué',
      replaced: 'Échoué',
      failed: 'Échoué',
      refunded: 'Remboursé',
    };
    return value ? labels[value] ?? value : 'Payé';
  };

  const meta: [string, string][] = [
    ['Référence du reçu', receipt.reference],
    ['Référence de mission', receipt.mission_public_id ?? '—'],
    ['Référence de la demande', receipt.request_reference ?? '—'],
    ['Client', receipt.client_name ?? '—'],
    ['Prestataire', receipt.provider_name ?? '—'],
    ['Montant payé', `${new Intl.NumberFormat('fr-FR').format(Number(receipt.payment_amount ?? receipt.provider_net ?? 0))} FCFA`],
    ['Date', fmtDate(receipt.issued_at)],
    ['Statut du paiement', paymentStatusLabel(receipt.payment_status ?? receipt.status)],
    ['Type de document', `${receipt.type} — ${TYPE_LABELS[receipt.type] ?? receipt.type}`],
    ['Émis par', receipt.issued_by],
  ];
  if (isCancelled) {
    meta.push(['Annulé le', receipt.cancelled_at ? fmtDate(receipt.cancelled_at) : '—']);
    if (receipt.cancel_reason) meta.push(['Motif d annulation', receipt.cancel_reason]);
  }

  const colX = doc.page.margins.left;
  const valueX = colX + 150;
  for (const [label, value] of meta) {
    const y = doc.y;
    doc.font('Helvetica').fontSize(10).fillColor('#555555').text(label, colX, y, { continued: false });
    doc.font('Helvetica-Bold').fillColor('#1a1a1a').text(value, valueX, y);
    doc.x = colX;
  }

  doc.moveDown(1);
  doc.moveTo(colX, doc.y).lineTo(doc.page.width - doc.page.margins.right, doc.y)
    .lineWidth(0.5).strokeColor('#999999').stroke();
  doc.moveDown(0.8);

  // Détail du contenu émis.
  let content: Record<string, unknown> = {};
  try {
    content = JSON.parse(receipt.content) as Record<string, unknown>;
  } catch {
    content = {};
  }
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#1a1a1a').text('DÉTAIL DE L OPÉRATION');
  doc.moveDown(0.4);
  for (const [key, value] of Object.entries(content)) {
    const y = doc.y;
    doc.font('Helvetica').fontSize(10).fillColor('#555555')
      .text(FIELD_LABELS[key] ?? key, colX, y);
    doc.font('Helvetica-Bold').fillColor('#1a1a1a')
      .text(formatValue(key, value), valueX, y, { width: doc.page.width - doc.page.margins.right - valueX });
    doc.x = colX;
  }

  // QR code de vérification : mène directement à la page publique d'authentification.
  try {
    const verifyUrl = `${env.PUBLIC_APP_URL.replace(/\/$/, '')}/verification-recu?reference=${encodeURIComponent(receipt.reference)}`;
    const qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 120, errorCorrectionLevel: 'M' });
    const qrSize = 108;
    const qrX = doc.page.width - doc.page.margins.right - qrSize;
    const qrY = Math.min(doc.y + 8, doc.page.height - doc.page.margins.bottom - qrSize - 54);
    doc.image(qr, qrX, qrY, { width: qrSize, height: qrSize });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1a1a1a')
      .text('VÉRIFICATION AUTHENTIQUE', doc.page.margins.left, qrY + 8, {
        width: doc.page.width - doc.page.margins.left - doc.page.margins.right - qrSize - 18,
      });
    doc.font('Helvetica').fontSize(8).fillColor('#555555')
      .text(`Scannez ce QR code ou consultez la page de vérification avec la référence ${receipt.reference}.`, doc.page.margins.left, qrY + 22, {
        width: doc.page.width - doc.page.margins.left - doc.page.margins.right - qrSize - 18,
      });
    doc.y = qrY + qrSize + 6;
    doc.x = doc.page.margins.left;
  } catch {
    // Si la génération du QR échoue, le PDF reste produit avec la référence texte.
  }

  // Pied de page.
  doc.moveDown(1.2);
  doc.font('Helvetica').fontSize(8).fillColor('#777777')
    .text(
      `Ce reçu est immuable : toute annulation est tracée avec motif et auteur (R6). ` +
      `Vérification publique : GET /api/v1/receipts/verify/${receipt.reference} (§20.8). ` +
      `Référence de série : AB-${receipt.type} — attribution continue sous verrou.`,
      doc.page.margins.left,
      doc.page.height - 70,
      { width: doc.page.width - doc.page.margins.left - doc.page.margins.right },
    );

  doc.end();
  return done;
}
