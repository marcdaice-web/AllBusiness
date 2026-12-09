import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne, withTransaction, type PoolConnection } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { dualValidationThreshold } from '../../common/utils/settings.js';
import { publicId } from '../../common/utils/reference-generator.js';

export interface Actor {
  id: number;
  publicId: string;
  permissions: Set<string>;
}

export interface JournalLineInput {
  accountId: number;
  side: 'debit' | 'credit';
  amount: number;
  label: string;
  financialAccountId?: number | null;
}

/**
 * Création d'écritures — appelée par les AUTRES modules (§17.6 : le module
 * paiements demande au module financier de créer les écritures).
 * L'équilibre débit/crédit est vérifié avant insertion (§12.4) ; les écritures
 * validées sont protégées en base (triggers, migrations 015/017).
 */
export async function createJournalEntry(
  conn: PoolConnection,
  input: {
    entryDate?: string;
    description: string;
    sourceType: string;
    sourceId?: number | null;
    missionId?: number | null;
    paymentId?: number | null;
    payoutId?: number | null;
    refundId?: number | null;
    reversalEntryId?: number | null;
    createdBy: string;
    lines: JournalLineInput[];
  },
): Promise<number> {
  if (input.lines.length < 2) throw AppError.validation('Une écriture nécessite au moins deux lignes');

  const totalDebit = input.lines.filter((l) => l.side === 'debit').reduce((s, l) => s + l.amount, 0);
  const totalCredit = input.lines.filter((l) => l.side === 'credit').reduce((s, l) => s + l.amount, 0);
  if (totalDebit !== totalCredit) {
    throw AppError.validation(
      `Écriture non équilibrée : débit ${totalDebit} ≠ crédit ${totalCredit}`,
      { totalDebit, totalCredit },
    );
  }
  for (const line of input.lines) {
    if (!Number.isSafeInteger(line.amount) || line.amount <= 0) {
      throw AppError.validation(`Montant de ligne invalide: ${line.amount}`);
    }
  }

  const year = new Date().getFullYear();
  const [seqRows] = await conn.query(
    'INSERT INTO sequence_counters (`name`, `last_value`) VALUES (?, 1) ON DUPLICATE KEY UPDATE `last_value` = `last_value` + 1',
    [`JE-${year}`],
  );
  void seqRows;
  const [countRows] = await conn.query('SELECT `last_value` AS v FROM sequence_counters WHERE `name` = ?', [
    `JE-${year}`,
  ]);
  const n = Number((countRows as { v: number }[])[0].v);
  const entryRef = `JE-${year}-${String(n).padStart(6, '0')}`;

  const [res] = await conn.query(
    `INSERT INTO journal_entries
      (entry_ref, entry_date, description, mission_id, payment_id, payout_id, refund_id,
       source_type, source_id, reversal_entry_id, created_by)
     VALUES (?, COALESCE(?, CURDATE()), ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entryRef,
      input.entryDate ?? null,
      input.description.slice(0, 255),
      input.missionId ?? null,
      input.paymentId ?? null,
      input.payoutId ?? null,
      input.refundId ?? null,
      input.sourceType,
      input.sourceId ?? null,
      input.reversalEntryId ?? null,
      input.createdBy.slice(0, 60),
    ],
  );
  const entryId = (res as { insertId: number }).insertId;

  for (const line of input.lines) {
    await conn.query(
      `INSERT INTO journal_lines (entry_id, account_id, side, amount, financial_account_id, label)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [entryId, line.accountId, line.side, line.amount, line.financialAccountId ?? null, line.label.slice(0, 160)],
    );
  }
  return entryId;
}

export interface TreasuryAccount {
  id: number;
  code: string;
  name: string;
  kind: string;
}

/** Comptes de trésorerie indexés par leur usage réel (§12.2). */
export async function treasuryAccounts(): Promise<TreasuryAccount[]> {
  return query<TreasuryAccount[]>(
    'SELECT id, code, name, kind FROM financial_accounts WHERE status = "active" ORDER BY id',
  );
}

export async function chartAccountByUsage(
  conn: PoolConnection | null,
  usage: string,
  kind?: string,
): Promise<number> {
  const sql = kind
    ? 'SELECT id FROM chart_of_accounts WHERE `usage` = ? AND kind = ? LIMIT 1'
    : 'SELECT id FROM chart_of_accounts WHERE `usage` = ? LIMIT 1';
  const params = kind ? [usage, kind] : [usage];
  const row = conn
    ? ((await conn.query(sql, params))[0] as { id: number }[])[0]
    : await queryOne<{ id: number }>(sql, params);
  if (!row) throw AppError.conflict(`Plan comptable incomplet (compte "${usage}" manquant) — à valider par le comptable`);
  return row.id;
}

/** Compte de trésorerie + compte du plan correspondant pour un moyen. */
export async function treasuryForMethod(
  conn: PoolConnection | null,
  method: string,
): Promise<{ financialAccountId: number; chartAccountId: number; label: string }> {
  const kindMap: Record<string, string> = {
    cash: 'cash',
    bank_transfer: 'bank',
    mtn_momo: 'mtn_momo',
    airtel_money: 'airtel_money',
    other: 'bank',
  };
  const kind = kindMap[method] ?? 'cash';
  const account = await treasuryAccountByKind(conn, kind);
  const chartCode = { cash: '5800', bank: '5810', mtn_momo: '5820', airtel_money: '5830' }[kind] ?? '5800';
  const chartRow = conn
    ? ((await conn.query('SELECT id FROM chart_of_accounts WHERE code = ?', [chartCode]))[0] as { id: number }[])[0]
    : await queryOne<{ id: number }>('SELECT id FROM chart_of_accounts WHERE code = ?', [chartCode]);
  if (!chartRow) {
    throw AppError.conflict('Compte de trésorerie manquant dans le plan comptable (provisoire)');
  }
  return { financialAccountId: account.id, chartAccountId: chartRow.id, label: account.name };
}

async function treasuryAccountByKind(conn: PoolConnection | null, kind: string): Promise<TreasuryAccount> {
  const sql = 'SELECT id, code, name, kind FROM financial_accounts WHERE kind = ? AND status = "active" LIMIT 1';
  const row = conn
    ? ((await conn.query(sql, [kind]))[0] as TreasuryAccount[])[0]
    : await queryOne<TreasuryAccount>(sql, [kind]);
  if (!row) throw AppError.conflict(`Aucun compte de trésorerie de type "${kind}" configuré`);
  return row;
}

/**
 * Solde théorique d'un compte (§12.7) : solde d'ouverture + écritures.
 * Ligne côté débit augmente un compte d'actif ; côté crédit le diminue.
 */
export async function treasuryBalance(financialAccountId: number): Promise<number> {
  const row = await queryOne<{ opening: number }>(
    'SELECT opening_balance AS opening FROM financial_accounts WHERE id = ?',
    [financialAccountId],
  );
  const sums = await queryOne<{ d: number; c: number }>(
    `SELECT COALESCE(SUM(CASE WHEN side = 'debit' THEN amount END), 0) AS d,
            COALESCE(SUM(CASE WHEN side = 'credit' THEN amount END), 0) AS c
     FROM journal_lines WHERE financial_account_id = ?`,
    [financialAccountId],
  );
  return Number(row?.opening ?? 0) + Number(sums?.d ?? 0) - Number(sums?.c ?? 0);
}

export async function listTreasuryAccounts(actor: Actor) {
  const accounts = await treasuryAccounts();
  const balances = await Promise.all(
    accounts.map(async (a) => ({
      ...a,
      balance: await treasuryBalance(a.id),
    })),
  );
  void actor;
  return balances;
}

export async function listJournal(
  actor: Actor,
  filters: { from?: string; to?: string; missionPublicId?: string; accountId?: number; page: number; pageSize: number },
) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.from) {
    where.push('e.entry_date >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    where.push('e.entry_date <= ?');
    params.push(filters.to);
  }
  if (filters.missionPublicId) {
    where.push('m.public_id = ?');
    params.push(filters.missionPublicId);
  }
  if (filters.accountId) {
    where.push('EXISTS (SELECT 1 FROM journal_lines jl2 WHERE jl2.entry_id = e.id AND jl2.account_id = ?)');
    params.push(filters.accountId);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM journal_entries e LEFT JOIN missions m ON m.id = e.mission_id ${whereSql}`,
    params,
  );
  const entries = await query(
    `SELECT e.entry_ref, e.entry_date, e.description, e.source_type, e.created_by, e.created_at,
            e.reversal_entry_id, m.public_id AS mission_public_id,
            GROUP_CONCAT(
              CONCAT(c.code, ' ', l.side, ' ', l.amount)
              ORDER BY l.side DESC, l.id SEPARATOR ' | '
            ) AS \`lines\`
     FROM journal_entries e
     LEFT JOIN missions m ON m.id = e.mission_id
     JOIN journal_lines l ON l.entry_id = e.id
     JOIN chart_of_accounts c ON c.id = l.account_id
     ${whereSql}
     GROUP BY e.id
     ORDER BY e.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );

  void actor;
  return { items: entries, total: Number(totalRow?.n ?? 0), page: filters.page, pageSize: filters.pageSize };
}

export interface TransferInput {
  fromAccountCode?: string;
  toAccountCode?: string;
  amount: number;
  motif: string;
  proofFileId?: string;
}

/**
 * Dépôt / retrait (§12.6) : préparateur et vérificateur DISTINCTS lorsque la
 * procédure l'exige (montant ≥ seuil → double validation §4.11).
 */
export async function prepareTransfer(actor: Actor, input: TransferInput) {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw AppError.validation('Montant invalide (entier FCFA positif attendu)');
  }
  if (!input.motif?.trim()) throw AppError.validation('Le motif est obligatoire');
  if (!input.fromAccountCode && !input.toAccountCode) {
    throw AppError.validation('Un compte source ou destination est requis');
  }

  const threshold = await dualValidationThreshold();
  const needsValidation = input.amount >= threshold;

  // Entité dédiée finance_transfers (migration 018) : statut de validation,
  // préparateur et vérificateur tracés (§12.6).
  const transferPublicId = publicId('TRF');
  await execute(
    null,
    `INSERT INTO finance_transfers (public_id, prepared_by, from_account_code, to_account_code, amount, motif, proof_file_id, status, needs_validation)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      transferPublicId,
      actor.id,
      input.fromAccountCode ?? null,
      input.toAccountCode ?? null,
      input.amount,
      input.motif.slice(0, 500),
      input.proofFileId ?? null,
      needsValidation ? 'pending_validation' : 'approved',
      needsValidation ? 1 : 0,
    ],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'finance.transfer_prepared',
    entityType: 'finance_transfer',
    entityId: transferPublicId,
    context: { amount: input.amount, needsValidation },
  });

  return { publicId: transferPublicId, amount: input.amount, status: needsValidation ? 'pending_validation' : 'approved' };
}

export async function validateTransfer(actor: Actor, transferPublicId: string, action: 'approve' | 'reject', reason?: string) {
  const t = await queryOne<{
    id: number;
    prepared_by: number;
    status: string;
    amount: number;
    needs_validation: number;
  }>('SELECT id, prepared_by, status, amount, needs_validation FROM finance_transfers WHERE public_id = ?', [
    transferPublicId,
  ]);
  if (!t) throw AppError.notFound('Opération introuvable');
  if (t.status !== 'pending_validation') {
    throw AppError.invalidTransition(`Opération déjà traitée (statut: ${t.status})`);
  }
  // Séparation des responsabilités (§4.11) : jamais son propre second valideur.
  if (t.prepared_by === actor.id) {
    throw AppError.forbidden('Le préparateur ne peut pas valider sa propre opération');
  }
  if (action === 'reject' && !reason?.trim()) {
    throw AppError.validation('Un motif est obligatoire pour rejeter');
  }

  await execute(null, 'UPDATE finance_transfers SET status = ?, validated_by = ?, reject_reason = ? WHERE id = ?', [
    action === 'approve' ? 'approved' : 'rejected',
    actor.id,
    reason ?? null,
    t.id,
  ]);

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: `finance.transfer_${action}`,
    entityType: 'finance_transfer',
    entityId: transferPublicId,
    reason: reason ?? null,
  });
  return { publicId: transferPublicId, status: action === 'approve' ? 'approved' : 'rejected' };
}

/** Exécution d'un dépôt / retrait approuvé : écritures équilibrées (§12.6). */
export async function executeTransfer(actor: Actor, transferPublicId: string) {
  const t = await queryOne<{
    id: number;
    from_account_code: string | null;
    to_account_code: string | null;
    amount: number;
    motif: string;
    status: string;
    needs_validation: number;
  }>('SELECT id, from_account_code, to_account_code, amount, motif, status, needs_validation FROM finance_transfers WHERE public_id = ?', [
    transferPublicId,
  ]);
  if (!t) throw AppError.notFound('Opération introuvable');
  if (t.status !== 'approved') {
    throw AppError.invalidTransition(`Exécution impossible (statut: ${t.status})`);
  }

  const isDeposit = Boolean(t.to_account_code) && !t.from_account_code;
  const isWithdrawal = Boolean(t.from_account_code) && !t.to_account_code;

  const entryId = await withTransaction(async (conn) => {
    const lines: JournalLineInput[] = [];

    if (isDeposit) {
      const treasury = await treasuryByCode(conn, t.to_account_code!);
      const externalId = await externalAccountId(conn);
      lines.push({ accountId: treasury.chartAccountId, side: 'debit', amount: t.amount, label: `Dépôt ${treasury.code}`, financialAccountId: treasury.id });
      lines.push({ accountId: externalId, side: 'credit', amount: t.amount, label: t.motif.slice(0, 160), financialAccountId: null });
    } else if (isWithdrawal) {
      const treasury = await treasuryByCode(conn, t.from_account_code!);
      const externalId = await externalAccountId(conn);
      lines.push({ accountId: externalId, side: 'debit', amount: t.amount, label: t.motif.slice(0, 160), financialAccountId: null });
      lines.push({ accountId: treasury.chartAccountId, side: 'credit', amount: t.amount, label: `Retrait ${treasury.code}`, financialAccountId: treasury.id });
    } else {
      const from = await treasuryByCode(conn, t.from_account_code!);
      const to = await treasuryByCode(conn, t.to_account_code!);
      lines.push({ accountId: to.chartAccountId, side: 'debit', amount: t.amount, label: `Transfert vers ${to.code}`, financialAccountId: to.id });
      lines.push({ accountId: from.chartAccountId, side: 'credit', amount: t.amount, label: `Transfert depuis ${from.code}`, financialAccountId: from.id });
    }

    const id = await createJournalEntry(conn, {
      description: `Trésorerie: ${t.motif}`.slice(0, 255),
      sourceType: 'transfer',
      sourceId: t.id,
      createdBy: actor.publicId,
      lines,
    });

    await conn.query(`UPDATE finance_transfers SET status = 'executed', executed_at = NOW(), entry_id = ? WHERE id = ?`, [id, t.id]);

    // Reçu BNK (§11.1) pour dépôt / retrait bancaire.
    const { issueReceipt } = await import('../receipts/receipts.service.js');
    await issueReceipt(conn, {
      type: 'BNK',
      journalEntryId: id,
      issuedBy: actor.publicId,
      content: {
        transferReference: transferPublicId,
        operation: isDeposit ? 'dépôt' : isWithdrawal ? 'retrait' : 'transfert interne',
        from: t.from_account_code,
        to: t.to_account_code,
        amount: t.amount,
        currency: 'XAF',
        motif: t.motif,
        executedBy: actor.publicId,
        executedAt: new Date().toISOString(),
      },
    });

    return id;
  });

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'finance.transfer_executed',
    entityType: 'finance_transfer',
    entityId: transferPublicId,
    context: { entryId },
  });

  return { publicId: transferPublicId, status: 'executed', entryId };
}

async function treasuryByCode(conn: PoolConnection, code: string): Promise<TreasuryAccount & { chartAccountId: number }> {
  const rows = (await conn.query('SELECT id, code, name, kind FROM financial_accounts WHERE code = ?', [code]))[0] as TreasuryAccount[];
  const account = rows[0];
  if (!account) throw AppError.badRequest(`Compte de trésorerie inconnu: ${code}`);
  const chartCode = { cash: '5800', bank: '5810', mtn_momo: '5820', airtel_money: '5830' }[account.kind];
  const chartRows = (await conn.query('SELECT id FROM chart_of_accounts WHERE code = ?', [chartCode]))[0] as { id: number }[];
  if (!chartRows[0]) throw AppError.conflict(`Compte du plan "${chartCode}" manquant`);
  return { ...account, chartAccountId: chartRows[0].id };
}

/** Compte « opérations externes » — plan provisoire à valider (§12.3). */
async function externalAccountId(conn: PoolConnection): Promise<number> {
  const rows = (await conn.query('SELECT id FROM chart_of_accounts WHERE code = ?', ['1090']))[0] as { id: number }[];
  if (!rows[0]) throw AppError.conflict('Compte 1090 (opérations externes) manquant — plan comptable à valider');
  return rows[0].id;
}

export async function listTransfers(actor: Actor) {
  void actor;
  return query(
    `SELECT t.public_id, t.from_account_code, t.to_account_code, t.amount, t.motif, t.status,
            t.needs_validation, t.created_at,
            p.public_id AS prepared_by_public_id,
            COALESCE(NULLIF(p.business_name, ''), NULLIF(TRIM(CONCAT_WS(' ', p.first_name, p.last_name)), ''), p.public_id) AS prepared_by_name,
            v.public_id AS validated_by_public_id
     FROM finance_transfers t
     LEFT JOIN users p ON p.id = t.prepared_by
     LEFT JOIN users v ON v.id = t.validated_by
     ORDER BY t.id DESC LIMIT 100`,
  );
}

/** Rapprochement (§12.7) : l'écart n'est jamais effacé pour équilibrer artificiellement. */
export async function reconcile(
  actor: Actor,
  input: { accountCode: string; observedBalance: number; observations?: string; proofFileId?: string },
) {
  const account = await queryOne<{ id: number; code: string; name: string }>(
    'SELECT id, code, name FROM financial_accounts WHERE code = ?',
    [input.accountCode],
  );
  if (!account) throw AppError.notFound('Compte introuvable');
  if (!Number.isSafeInteger(input.observedBalance)) {
    throw AppError.validation('Solde constaté invalide (entier attendu)');
  }

  const theoretical = await treasuryBalance(account.id);
  const difference = input.observedBalance - theoretical;

  const res = await execute(null,
    `INSERT INTO reconciliations (financial_account_id, theoretical_balance, observed_balance, difference, observations, proof_file_id, reconciled_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [account.id, theoretical, input.observedBalance, difference, input.observations ?? null, input.proofFileId ?? null, actor.id],
  );

  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'finance.reconciled',
    entityType: 'financial_account',
    entityId: account.code,
    context: { theoretical, observed: input.observedBalance, difference },
  });

  return {
    account: account.code,
    theoreticalBalance: theoretical,
    observedBalance: input.observedBalance,
    difference,
    reconciliationId: res.insertId,
  };
}

export async function listReconciliations() {
  return query(
    `SELECT r.id, a.code AS account_code, r.theoretical_balance, r.observed_balance, r.difference,
            r.observations, r.reconciled_at, u.public_id AS reconciled_by_public_id
     FROM reconciliations r
     JOIN financial_accounts a ON a.id = r.financial_account_id
     JOIN users u ON u.id = r.reconciled_by
     ORDER BY r.id DESC LIMIT 100`,
  );
}

/** Indicateurs financiers calculés depuis les données sources (§12.8, §15.2). */
export async function listCommissionRates() {
  return query<Record<string, unknown>[]>(
    `SELECT id, sector, category, subcategory, rate_pct, min_amount, max_amount, notes, status,
            created_at, updated_at
     FROM commission_rates ORDER BY sector, category, subcategory`,
  );
}

interface CommissionRateInput {
  sector: string;
  category?: string | null;
  subcategory?: string | null;
  ratePct: number;
  minAmount?: number | null;
  maxAmount?: number | null;
  notes?: string | null;
  status?: 'active' | 'inactive';
}

/** Un taux ne peut pas être négatif, dépasser 100 % ni dépasser son plafond. */
function checkRate(input: CommissionRateInput) {
  if (!input.sector?.trim()) throw AppError.validation('Le secteur est obligatoire');
  if (input.ratePct < 0 || input.ratePct > 100) {
    throw AppError.validation('Le taux de commission doit être compris entre 0 et 100 %');
  }
  if (
    input.minAmount != null &&
    input.maxAmount != null &&
    input.maxAmount > 0 &&
    input.minAmount > input.maxAmount
  ) {
    throw AppError.validation('Le montant minimum ne peut pas dépasser le montant maximum');
  }
}

/** Refuse un doublon incompatible : même secteur, catégorie, sous-catégorie et
 *  même tranche de montant actifs. Des tranches différentes restent autorisées,
 *  car le taux peut varier selon le montant concerné. */
async function assertNoDuplicate(input: CommissionRateInput, exceptId?: number) {
  if ((input.status ?? 'active') !== 'active') return;
  const duplicate = await queryOne<{ id: number }>(
    `SELECT id FROM commission_rates
     WHERE sector = ? AND COALESCE(category, '') = ? AND COALESCE(subcategory, '') = ?
       AND COALESCE(min_amount, -1) = ? AND COALESCE(max_amount, -1) = ?
       AND status = 'active' AND id <> ? LIMIT 1`,
    [
      input.sector.trim(),
      input.category?.trim() ?? '',
      input.subcategory?.trim() ?? '',
      input.minAmount ?? -1,
      input.maxAmount ?? -1,
      exceptId ?? 0,
    ],
  );
  if (duplicate) {
    throw AppError.conflict(
      'Un taux actif existe déjà pour ce secteur, cette catégorie et cette tranche de montant',
    );
  }
}

export async function createCommissionRate(body: CommissionRateInput) {
  checkRate(body);
  await assertNoDuplicate(body);
  await execute(
    null,
    `INSERT INTO commission_rates (sector, category, subcategory, rate_pct, min_amount, max_amount, notes, status)
     VALUES (?,?,?,?,?,?,?,?)`,
    [
      body.sector.trim(),
      body.category?.trim() || null,
      body.subcategory?.trim() || null,
      body.ratePct,
      body.minAmount ?? null,
      body.maxAmount ?? null,
      body.notes?.trim() || null,
      body.status ?? 'active',
    ],
  );
  return { created: true };
}

export async function updateCommissionRate(id: number, body: CommissionRateInput) {
  checkRate(body);
  const existing = await queryOne<{ id: number }>('SELECT id FROM commission_rates WHERE id = ?', [id]);
  if (!existing) throw AppError.notFound('Ligne du barème introuvable');
  await assertNoDuplicate(body, id);
  await execute(
    null,
    `UPDATE commission_rates
     SET sector = ?, category = ?, subcategory = ?, rate_pct = ?, min_amount = ?, max_amount = ?, notes = ?, status = ?
     WHERE id = ?`,
    [
      body.sector.trim(),
      body.category?.trim() || null,
      body.subcategory?.trim() || null,
      body.ratePct,
      body.minAmount ?? null,
      body.maxAmount ?? null,
      body.notes?.trim() || null,
      body.status ?? 'active',
      id,
    ],
  );
  return { updated: true, id };
}

export async function deleteCommissionRate(id: number) {
  await execute(null, 'DELETE FROM commission_rates WHERE id = ?', [id]);
  return { deleted: true };
}

export async function financialIndicators() {
  const [confirmed, commissions, payoutSum, refundSum, pendingValidation, marketplace] = await Promise.all([
    queryOne<{ total: number }>(`SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE status IN ('confirmed','reconciled')`),
    queryOne<{ charge: number; reversal: number }>(
      `SELECT COALESCE(SUM(CASE WHEN kind = 'charge' THEN amount END), 0) AS charge,
              COALESCE(SUM(CASE WHEN kind = 'reversal' THEN amount END), 0) AS reversal
       FROM commissions`,
    ),
    queryOne<{ total: number }>(`SELECT COALESCE(SUM(amount), 0) AS total FROM payouts WHERE status IN ('approved','paid')`),
    queryOne<{ total: number }>(`SELECT COALESCE(SUM(amount), 0) AS total FROM refunds WHERE status = 'processed'`),
    queryOne<{ n: number }>(
      `SELECT (SELECT COUNT(*) FROM payments WHERE status = 'pending')
            + (SELECT COUNT(*) FROM payouts WHERE status = 'pending_validation')
            + (SELECT COUNT(*) FROM refunds WHERE status = 'pending_validation')
            + (SELECT COUNT(*) FROM finance_transfers WHERE status = 'pending_validation') AS n`,
    ),
    queryOne<{ volume: number; commission: number; sales: number }>(
      `SELECT COALESCE(SUM(sale_amount), 0) AS volume,
              COALESCE(SUM(commission_amount), 0) AS commission,
              COUNT(*) AS sales
       FROM product_sales WHERE status = 'confirmed'`,
    ),
  ]);

  const charge = Number(commissions?.charge ?? 0);
  const reversal = Number(commissions?.reversal ?? 0);
  const refundTotal = Number(refundSum?.total ?? 0);
  const confirmedTotal = Number(confirmed?.total ?? 0);
  const payouts = Number(payoutSum?.total ?? 0);

  const accounts = await treasuryAccounts();
  const balances = await Promise.all(
    accounts.map(async (a) => ({ code: a.code, name: a.name, balance: await treasuryBalance(a.id) })),
  );

  const gaps = await queryOne<{ total: number; n: number }>(
    'SELECT COALESCE(SUM(ABS(difference)), 0) AS total, COUNT(*) AS n FROM reconciliations WHERE difference <> 0',
  );

  const marketplaceCommission = Number(marketplace?.commission ?? 0);
  return {
    // Volume ≠ revenus : les deux sont affichés séparément pour éviter le
    // double comptage (§12.8).
    volumeTransactions: confirmedTotal,
    commissionsNet: charge - reversal + marketplaceCommission,
    marketplaceSalesVolume: Number(marketplace?.volume ?? 0),
    marketplaceSalesCount: Number(marketplace?.sales ?? 0),
    marketplaceCommission,
    dueToProviders: confirmedTotal - refundTotal - (charge - reversal) - payouts,
    payoutsDone: payouts,
    refunds: refundTotal,
    treasuryBalances: balances,
    reconciliationGaps: { count: Number(gaps?.n ?? 0), total: Number(gaps?.total ?? 0) },
    pendingValidation: Number(pendingValidation?.n ?? 0),
  };
}
