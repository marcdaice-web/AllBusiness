// Activité du prestataire — export PDF (missions, ordres signés, incidents,
// opérations financières). Données strictement limitées au compte connecté.
import PDFDocument from 'pdfkit';
import { query, queryOne } from '../../config/database.js';

interface ActivityFilters {
  from?: string;
  to?: string;
}

function dateFr(value: unknown): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function money(value: unknown): string {
  return `${Math.round(Number(value) || 0).toLocaleString('fr-FR')} FCFA`;
}

/** Récupère l'activité réelle du prestataire sur la période demandée. */
export async function loadProviderActivity(providerUserId: number, filters: ActivityFilters) {
  const from = filters.from ? `${filters.from} 00:00:00` : null;
  const to = filters.to ? `${filters.to} 23:59:59` : null;
  const period = (column: string): string =>
    from && to ? `AND ${column} BETWEEN ? AND ?` : from ? `AND ${column} >= ?` : to ? `AND ${column} <= ?` : '';
  const periodParams = from && to ? [from, to] : from ? [from] : to ? [to] : [];

  const missions = await query<Record<string, unknown>[]>(
    `SELECT m.public_id, m.title, m.status, m.amount, m.deposit_amount,
            (m.commission_rate_bp / 100) AS commission_rate_pct, m.created_at, m.refuse_reason,
            c.first_name AS client_first_name, c.last_name AS client_last_name
     FROM missions m JOIN users c ON c.id = m.client_user_id
     WHERE m.provider_user_id = ? ${period('m.created_at')}
     ORDER BY m.created_at DESC`,
    [providerUserId, ...periodParams],
  );
  const orders = await query<Record<string, unknown>[]>(
    `SELECT mo.version, mo.provider_signer_name, mo.provider_signed_at,
            mo.ops_signer_name, mo.ops_signed_at, m.public_id
     FROM mission_orders mo JOIN missions m ON m.id = mo.mission_id
     WHERE m.provider_user_id = ? AND mo.provider_signed_at IS NOT NULL ${period('mo.provider_signed_at')}
     ORDER BY mo.provider_signed_at DESC`,
    [providerUserId, ...periodParams],
  );
  const payouts = await query<Record<string, unknown>[]>(
    `SELECT p.public_id, p.amount, p.status, p.method, p.created_at, p.paid_at, m.public_id AS mission_public_id
     FROM payouts p JOIN missions m ON m.id = p.mission_id
     WHERE p.provider_user_id = ? ${period('p.created_at')}
     ORDER BY p.created_at DESC`,
    [providerUserId, ...periodParams],
  );
  const incidents = await query<Record<string, unknown>[]>(
    `SELECT t.reference, t.subject, t.status, t.created_at
     FROM support_tickets t WHERE t.client_user_id = ? ${period('t.created_at')}
     ORDER BY t.created_at DESC`,
    [providerUserId, ...periodParams],
  );
  const identity = await queryOne<{ first_name: string | null; last_name: string | null; public_id: string }>(
    'SELECT first_name, last_name, public_id FROM users WHERE id = ?',
    [providerUserId],
  );
  return { missions, orders, payouts, incidents, identity, from: filters.from ?? null, to: filters.to ?? null };
}

type Activity = Awaited<ReturnType<typeof loadProviderActivity>>;

export function renderProviderActivityPdf(activity: Activity): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const navy = '#1e3a8a';
    const blue = '#2563eb';
    const ink = '#111827';
    const muted = '#64748b';
    const line = '#dbe3ef';
    const width = doc.page.width - 84;
    const name =
      [activity.identity?.first_name, activity.identity?.last_name].filter(Boolean).join(' ').trim() ||
      activity.identity?.public_id ||
      'Prestataire';
    const periodLabel = `${activity.from ? dateFr(activity.from) : 'origine'} → ${activity.to ? dateFr(activity.to) : "aujourd'hui"}`;

    const header = () => {
      doc.rect(0, 0, doc.page.width, 7).fill(blue);
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(17).text('ALL BUSINESS', 42, 30);
      doc.fillColor(muted).font('Helvetica').fontSize(9).text('Historique d’activité du prestataire', 42, 51);
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(10).text(name, 42, 30, { width, align: 'right' });
      doc.fillColor(muted).font('Helvetica').fontSize(8).text(`Période : ${periodLabel}`, 42, 46, { width, align: 'right' });
      doc.moveTo(42, 68).lineTo(doc.page.width - 42, 68).strokeColor(line).lineWidth(1).stroke();
      return 84;
    };

    const ensure = (y: number, needed: number): number => {
      if (y + needed < doc.page.height - 58) return y;
      doc.addPage();
      return header();
    };

    const section = (title: string, y: number, count: number): number => {
      y = ensure(y, 46);
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(11.5).text(title, 42, y);
      doc.fillColor(muted).font('Helvetica').fontSize(8).text(`${count} élément(s)`, 42, y, { width, align: 'right' });
      y += 17;
      doc.moveTo(42, y).lineTo(doc.page.width - 42, y).strokeColor(line).stroke();
      return y + 8;
    };

    const row = (y: number, left: string, right: string, note?: string): number => {
      y = ensure(y, note ? 34 : 22);
      doc.fillColor(ink).font('Helvetica').fontSize(8.5).text(left, 46, y, { width: width - 140, lineBreak: false, ellipsis: true });
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.5).text(right, 42, y, { width: width - 4, align: 'right' });
      if (note) {
        doc.fillColor(muted).font('Helvetica').fontSize(7.6).text(note, 46, y + 12, { width: width - 8, lineBreak: false, ellipsis: true });
      }
      doc.moveTo(42, y + (note ? 24 : 15)).lineTo(doc.page.width - 42, y + (note ? 24 : 15)).strokeColor('#eef2f8').stroke();
      return y + (note ? 30 : 21);
    };

    let y = header();
    const totalNet = activity.missions.reduce((sum, m) => sum + Number(m.amount || 0), 0);
    const paid = activity.payouts.filter((p) => p.status === 'paid').reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const pending = activity.payouts.filter((p) => p.status !== 'paid').reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const cards = [
      ['Missions', String(activity.missions.length)],
      ['Montant cumulé', money(totalNet)],
      ['Reversements payés', money(paid)],
      ['En attente', money(pending)],
    ];
    const cardW = (width - 24) / 4;
    cards.forEach(([label, value], index) => {
      const x = 42 + index * (cardW + 8);
      doc.roundedRect(x, y, cardW, 46, 6).fillAndStroke('#f4f7fd', line);
      doc.fillColor(muted).font('Helvetica').fontSize(7).text(label, x + 8, y + 8, { width: cardW - 16 });
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(11).text(value, x + 8, y + 24, { width: cardW - 16, lineBreak: false });
    });
    y += 62;

    y = section('Missions reçues', y, activity.missions.length);
    if (!activity.missions.length) {
      doc.fillColor(muted).font('Helvetica-Oblique').fontSize(8.5).text('Aucune mission sur la période.', 46, y);
      y += 22;
    }
    activity.missions.forEach((m) => {
      const client = [m.client_first_name, m.client_last_name].filter(Boolean).join(' ') || 'Client';
      y = row(
        y,
        `${String(m.public_id)} · ${String(m.title || 'Prestation')}`,
        money(m.amount),
        `${client} · ${dateFr(m.created_at)} · statut ${String(m.status)}${m.refuse_reason ? ` · motif : ${String(m.refuse_reason)}` : ''}`,
      );
    });

    y += 8;
    y = section('Documents signés', y, activity.orders.length);
    if (!activity.orders.length) {
      doc.fillColor(muted).font('Helvetica-Oblique').fontSize(8.5).text('Aucun ordre de mission signé sur la période.', 46, y);
      y += 22;
    }
    activity.orders.forEach((o) => {
      y = row(
        y,
        `${String(o.public_id)} · ordre v${String(o.version)}`,
        'Signé',
        `Prestataire : ${String(o.provider_signer_name || '—')} · ${dateFr(o.provider_signed_at)}${o.ops_signed_at ? ` · Opérations : ${String(o.ops_signer_name || '—')} · ${dateFr(o.ops_signed_at)}` : ''}`,
      );
    });

    y += 8;
    y = section('Incidents et assistance', y, activity.incidents.length);
    if (!activity.incidents.length) {
      doc.fillColor(muted).font('Helvetica-Oblique').fontSize(8.5).text('Aucun incident déclaré sur la période.', 46, y);
      y += 22;
    }
    activity.incidents.forEach((t) => {
      y = row(y, `${String(t.reference)} · ${String(t.subject)}`, String(t.status), dateFr(t.created_at));
    });

    y += 8;
    y = section('Opérations financières', y, activity.payouts.length);
    if (!activity.payouts.length) {
      doc.fillColor(muted).font('Helvetica-Oblique').fontSize(8.5).text('Aucun reversement sur la période.', 46, y);
      y += 22;
    }
    activity.payouts.forEach((p) => {
      y = row(
        y,
        `${String(p.public_id)} · mission ${String(p.mission_public_id)}`,
        money(p.amount),
        `${String(p.status)} · ${dateFr(p.paid_at || p.created_at)}`,
      );
    });

    const range = doc.bufferedPageRange();
    for (let index = range.start; index < range.start + range.count; index += 1) {
      doc.switchToPage(index);
      const footerY = doc.page.height - 38;
      doc.moveTo(42, footerY - 8).lineTo(doc.page.width - 42, footerY - 8).strokeColor(line).stroke();
      doc.fillColor(muted).font('Helvetica').fontSize(7.5)
        .text('ALL BUSINESS — document confidentiel, généré à partir des données réelles du compte.', 42, footerY, {
          width: width - 90,
        });
      doc.fillColor(muted).font('Helvetica').fontSize(7.5)
        .text(`Page ${index + 1} / ${range.count}`, 42, footerY, { width, align: 'right' });
    }
    doc.end();
  });
}
