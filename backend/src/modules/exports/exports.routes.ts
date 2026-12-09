// Exports des listes autorisées (§4.12, §4.16, §12/§20).
// L'interface ne propose que DEUX formats : PDF et Excel (.xlsx). Le CSV reste
// disponible en API pour compatibilité, mais n'est plus exposé dans les écrans.
// Règle R8 : chaque export vérifie la permission « export.run » côté serveur ET
// le périmètre de données de l'acteur (own vs all, mêmes règles que les listes).
import { Router } from 'express';
import type { Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { query } from '../../config/database.js';
import { renderTablePdf, renderTableXlsx, type ExportTable } from './exports.render.js';

type Actor = {
  id: number;
  publicId: string;
  accountType: string;
  permissions: Set<string>;
  firstName?: string | null;
  lastName?: string | null;
};

const actor = (req: { auth?: { id: number; publicId: string; accountType: string; permissions: Set<string>; firstName?: string | null; lastName?: string | null } }): Actor => {
  const a = req.auth;
  if (!a) throw new Error('auth manquant');
  return {
    id: a.id,
    publicId: a.publicId,
    accountType: a.accountType,
    permissions: a.permissions,
    firstName: a.firstName,
    lastName: a.lastName,
  };
};

function csv(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = value instanceof Date ? value.toISOString().replace('T', ' ').slice(0, 19) : String(value);
  return `"${s.replace(/"/g, '""')}"`;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const bom = '\uFEFF';
  const body = [headers.map(csv).join(';'), ...rows.map((r) => r.map(csv).join(';'))].join('\r\n');
  return `${bom}${body}`;
}

function sendCsv(res: Response, filename: string, table: ExportTable) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(toCsv(table.headers, table.rows));
}

async function sendFormatted(
  res: Response,
  baseName: string,
  format: 'pdf' | 'xlsx' | 'csv',
  table: ExportTable,
) {
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'pdf') {
    const pdf = await renderTablePdf(table);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}-${stamp}.pdf"`);
    res.send(pdf);
    return;
  }
  if (format === 'xlsx') {
    const xlsx = await renderTableXlsx(table);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}-${stamp}.xlsx"`);
    res.send(xlsx);
    return;
  }
  sendCsv(res, `${baseName}-${stamp}.csv`, table);
}

const stampLabel = (): string => `Généré le ${new Date().toLocaleString('fr-FR')} — ALL BUSINESS`;

/* ------------------------------- Jeux de données ------------------------------- */

async function requestsTable(a: Actor): Promise<ExportTable> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (!a.permissions.has('request.view_all')) {
    where.push('(r.client_user_id = ? OR r.assigned_agent_id = ?)');
    params.push(a.id, a.id);
  }
  const rows = await query<RowDataPacket[]>(
    `SELECT r.reference AS reference, r.title AS title, r.status AS status,
            COALESCE(c.name, '') AS category, r.location AS location, r.budget_fcfa AS budget,
            r.created_at AS created_at, CONCAT(u.first_name, ' ', u.last_name) AS client
     FROM service_requests r
     LEFT JOIN service_categories c ON c.id = r.category_id
     JOIN users u ON u.id = r.client_user_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY r.id DESC`,
    params,
  );
  return {
    title: 'Demandes de service',
    subtitle: stampLabel(),
    headers: ['Référence', 'Objet', 'Statut', 'Catégorie', 'Lieu', 'Budget (FCFA)', 'Créée le', 'Client'],
    rows: rows.map((r) => [r.reference, r.title, r.status, r.category, r.location, r.budget, r.created_at, r.client]),
  };
}

async function missionsTable(a: Actor): Promise<ExportTable> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (!a.permissions.has('mission.view_all')) {
    where.push('(m.client_user_id = ? OR m.provider_user_id = ?)');
    params.push(a.id, a.id);
  }
  const rows = await query<RowDataPacket[]>(
    `SELECT m.public_id AS public_id, m.title AS title, m.status AS status, m.amount AS amount,
            m.deposit_amount AS deposit_amount, m.currency AS currency,
            (m.commission_rate_bp / 100) AS commission_rate_pct,
            m.start_date AS start_date, m.end_date AS end_date, m.created_at AS created_at,
            CONCAT(c.first_name, ' ', c.last_name) AS client,
            CONCAT(COALESCE(p.first_name, ''), ' ', COALESCE(p.last_name, '')) AS provider
     FROM missions m
     JOIN users c ON c.id = m.client_user_id
     LEFT JOIN users p ON p.id = m.provider_user_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY m.id DESC`,
    params,
  );
  return {
    title: 'Missions et ordres de mission',
    subtitle: stampLabel(),
    headers: ['Référence', 'Objet', 'Statut', 'Montant (FCFA)', 'Acompte (FCFA)', 'Commission (%)',
      'Début prévu', 'Fin prévue', 'Créée le', 'Client', 'Prestataire'],
    rows: rows.map((r) => [
      r.public_id, r.title, r.status, r.amount, r.deposit_amount, r.commission_rate_pct,
      r.start_date, r.end_date, r.created_at, r.client, r.provider,
    ]),
  };
}

async function paymentsTable(a: Actor): Promise<ExportTable> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (!(a.permissions.has('payment.view_all') || a.permissions.has('audit.view'))) {
    where.push('(p.payer_user_id = ? OR p.beneficiary_user_id = ? OR p.registered_by = ?)');
    params.push(a.id, a.id, a.id);
  }
  const rows = await query<RowDataPacket[]>(
    `SELECT p.public_id AS public_id, m.public_id AS mission_public_id, m.title AS mission_title,
            p.amount AS amount, p.method AS method, p.external_reference AS external_reference,
            p.status AS status, p.confirmation_mode AS confirmation_mode,
            p.confirmed_at AS confirmed_at, p.created_at AS created_at,
            (SELECT rc.reference FROM receipts rc WHERE rc.payment_id = p.id ORDER BY rc.id DESC LIMIT 1) AS receipt_reference
     FROM payments p LEFT JOIN missions m ON m.id = p.mission_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY p.id DESC`,
    params,
  );
  return {
    title: 'Paiements et encaissements',
    subtitle: stampLabel(),
    headers: ['Référence', 'Mission', 'Objet mission', 'Montant (FCFA)', 'Moyen', 'Référence externe', 'Statut',
      'Confirmation', 'Confirmé le', 'Enregistré le', 'Reçu'],
    rows: rows.map((r) => [
      r.public_id, r.mission_public_id, r.mission_title, r.amount, r.method, r.external_reference,
      r.status, r.confirmation_mode, r.confirmed_at, r.created_at, r.receipt_reference,
    ]),
  };
}

async function journalTable(): Promise<ExportTable> {
  const rows = await query<RowDataPacket[]>(
    `SELECT e.entry_ref AS entry_ref, e.entry_date AS entry_date, e.description AS description,
            e.source_type AS source_type,
            GROUP_CONCAT(CONCAT(c.code, ' ', l.side, ' ', l.amount) ORDER BY l.side DESC, l.id SEPARATOR ' | ') AS lines,
            m.public_id AS mission_public_id, e.created_at AS created_at
     FROM journal_entries e
     LEFT JOIN journal_lines l ON l.entry_id = e.id
     LEFT JOIN chart_of_accounts c ON c.id = l.account_id
     LEFT JOIN missions m ON m.id = e.mission_id
     GROUP BY e.id, e.entry_ref, e.entry_date, e.description, e.source_type, m.public_id, e.created_at
     ORDER BY e.id DESC`,
  );
  return {
    title: 'Journal comptable',
    subtitle: stampLabel(),
    headers: ['Référence écriture', 'Date', 'Description', 'Source', 'Lignes (compte sens montant)', 'Mission', 'Créée le'],
    rows: rows.map((r) => [r.entry_ref, r.entry_date, r.description, r.source_type, r.lines, r.mission_public_id, r.created_at]),
  };
}

async function auditTable(a: Actor, filters: { from?: string; to?: string } = {}): Promise<ExportTable> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.from) {
    where.push('a.created_at >= ?');
    params.push(`${filters.from} 00:00:00`);
  }
  if (filters.to) {
    where.push('a.created_at <= ?');
    params.push(`${filters.to} 23:59:59`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query<RowDataPacket[]>(
    `SELECT a.id AS id, a.action AS action, a.entity_type AS entity_type, a.entity_id AS entity_id,
            a.result AS result, a.reason AS reason, a.ip_address AS ip_address, a.created_at AS created_at,
            COALESCE(u.public_id, '') AS actor
     FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
     ${whereSql}
     ORDER BY a.id DESC`,
    params,
  );
  const adminName = [a.firstName, a.lastName].filter(Boolean).join(' ').trim() || a.publicId;
  return {
    title: "Historique d'activités",
    subtitle: `Généré par ${adminName} — ${stampLabel()}`,
    headers: ['ID', 'Action', 'Entité', 'ID entité', 'Résultat', 'Motif', 'IP', 'Horodatage', 'Acteur'],
    rows: rows.map((r) => [
      r.id, r.action, r.entity_type, r.entity_id, r.result, r.reason, r.ip_address, r.created_at, r.actor,
    ]),
  };
}

async function salesTable(a: Actor): Promise<ExportTable> {
  const canAll = a.permissions.has('sale.view_all');
  const rows = await query<RowDataPacket[]>(
    `SELECT s.public_id, s.product_name, s.buyer_name, s.sale_amount, s.commission_rate_bp,
            s.commission_amount, s.status, s.sold_at,
            COALESCE(u.business_name, TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')))) AS seller_name
     FROM product_sales s JOIN users u ON u.id = s.seller_user_id
     ${canAll ? '' : 'WHERE s.seller_user_id = ?'}
     ORDER BY s.sold_at DESC, s.id DESC`,
    canAll ? [] : [a.id],
  );
  return {
    title: 'Ventes vendeurs et commissions ALL BUSINESS',
    subtitle: stampLabel(),
    headers: ['Référence', 'Produit', 'Vendeur', 'Acheteur', 'Montant vente (FCFA)', 'Commission (%)',
      'Commission (FCFA)', 'Net vendeur (FCFA)', 'Statut', 'Vendue le'],
    rows: rows.map((r) => [
      r.public_id, r.product_name, r.seller_name, r.buyer_name, r.sale_amount,
      Number(r.commission_rate_bp) / 100, r.commission_amount,
      Number(r.sale_amount) - Number(r.commission_amount), r.status, r.sold_at,
    ]),
  };
}

/* --------------------------------- Routes --------------------------------- */

export const exportsRouter = Router();
exportsRouter.use(authenticate, requirePermission('export.run'));

for (const format of ['pdf', 'xlsx', 'csv'] as const) {
  exportsRouter.get(`/requests.${format}`, async (req, res) => {
    await sendFormatted(res, 'all-business-demandes', format, await requestsTable(actor(req)));
  });
  exportsRouter.get(`/missions.${format}`, async (req, res) => {
    await sendFormatted(res, 'all-business-missions', format, await missionsTable(actor(req)));
  });
  exportsRouter.get(`/payments.${format}`, async (req, res) => {
    await sendFormatted(res, 'all-business-paiements', format, await paymentsTable(actor(req)));
  });
  exportsRouter.get(`/journal.${format}`, requirePermission('finance.journal'), async (req, res) => {
    await sendFormatted(res, 'all-business-journal', format, await journalTable());
  });
  exportsRouter.get(`/audit.${format}`, requirePermission('audit.view'), async (req, res) => {
    const date = (value: unknown): string | undefined =>
      typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
    const filters = { from: date(req.query.from), to: date(req.query.to) };
    await sendFormatted(res, 'all-business-audit', format, await auditTable(actor(req), filters));
  });
  exportsRouter.get(`/sales.${format}`, requirePermission('sale.view_own', 'sale.view_all'), async (req, res) => {
    await sendFormatted(res, 'all-business-ventes', format, await salesTable(actor(req)));
  });
}
