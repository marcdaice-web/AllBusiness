// Socle partagé de l'espace responsable financier : libellés, listes et
// éléments d'interface communs à toutes les pages (même en-tête, mêmes badges
// numérotés, mêmes filtres). Une seule identité visuelle sur tout l'espace.
import { useEffect, useState, type ReactNode } from 'react';
import { formatFcfa } from '../../common/format';
import { financeApi } from '../../api/endpoints';
import { Alert, DataTable, Empty } from '../../components/ui';

export type FinanceBadgeTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';

export interface FinanceBadgeItem {
  key: string;
  label: string;
  value: ReactNode;
  tone?: FinanceBadgeTone;
}

export const STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  confirmed: 'Confirmé',
  rejected: 'Rejeté',
  failed: 'Échoué',
  pending_validation: 'En validation',
  approved: 'Approuvé',
  paid: 'Payé',
  executed: 'Exécuté',
  open: 'Ouvert',
  resolved: 'Résolu',
  completed: 'Validée',
  cancelled: 'Annulée',
  submitted: 'Transmis',
  in_review: 'En examen',
  assigned: 'Affecté',
  mission_created: 'Dossier validé',
  closed: 'Clôturé',
  draft: 'Brouillon',
  refused: 'Refusée',
  order_sent: 'Ordre envoyé',
  accepted: 'Acceptée',
  deposit_pending: 'Acompte en attente',
  in_progress: 'En cours',
  on_hold: 'Suspendue',
  evidence_submitted: 'Preuves soumises',
  awaiting_client_confirmation: 'Attente client',
};

export function asList<T>(res: { items: T[] } | T[] | null | undefined): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

export function money(value: unknown): string {
  return formatFcfa(Number(value ?? 0));
}

export function text(value: unknown, fallback = '—'): string {
  if (value === null || value === undefined || value === '') return fallback;
  return String(value);
}

/** Ligne du barème des commissions, normalisée depuis la réponse du backend. */
export interface CommissionRate {
  id: number;
  sector: string;
  category?: string | null;
  subcategory?: string | null;
  ratePct: number;
  minAmount?: number | null;
  maxAmount?: number | null;
  notes?: string | null;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
}

export function toCommissionRate(row: Record<string, unknown>): CommissionRate {
  return {
    id: Number(row.id ?? 0),
    sector: String(row.sector ?? '—'),
    category: row.category ? String(row.category) : null,
    subcategory: row.subcategory ? String(row.subcategory) : null,
    ratePct: Number(row.ratePct ?? row.rate_pct ?? 0),
    minAmount:
      row.minAmount != null ? Number(row.minAmount) : row.min_amount != null ? Number(row.min_amount) : null,
    maxAmount:
      row.maxAmount != null ? Number(row.maxAmount) : row.max_amount != null ? Number(row.max_amount) : null,
    notes: row.notes ? String(row.notes) : null,
    status: row.status ? String(row.status) : 'active',
    createdAt: row.createdAt ? String(row.createdAt) : row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updatedAt ? String(row.updatedAt) : row.updated_at ? String(row.updated_at) : undefined,
  };
}

/** « Montant ou tranche » : montant unique, fourchette ou seuil, jamais inventé. */
export function formatAmountRange(min?: number | null, max?: number | null): string {
  const hasMin = min !== null && min !== undefined && Number.isFinite(Number(min));
  const hasMax = max !== null && max !== undefined && Number.isFinite(Number(max)) && Number(max) > 0;
  if (hasMin && hasMax) {
    return Number(min) === Number(max) ? money(min) : `${money(min)} – ${money(max)}`;
  }
  if (hasMin) return `À partir de ${money(min)}`;
  if (hasMax) return `Jusqu'à ${money(max)}`;
  return '—';
}

/** Commission correspondante, calculée uniquement à partir du montant et du taux saisis. */
export function formatCommissionRange(
  min?: number | null,
  max?: number | null,
  ratePct?: number | null,
): string {
  const rate = Number(ratePct ?? 0);
  if (!Number.isFinite(rate)) return '—';
  const hasMin = min !== null && min !== undefined && Number.isFinite(Number(min)) && Number(min) >= 0;
  const hasMax = max !== null && max !== undefined && Number.isFinite(Number(max)) && Number(max) > 0;
  const calc = (amount: number) => Math.round((amount * rate) / 100);
  if (hasMin && hasMax) {
    const low = calc(Number(min));
    const high = calc(Number(max));
    return low === high ? money(low) : `${money(low)} – ${money(high)}`;
  }
  if (hasMin) return money(calc(Number(min)));
  if (hasMax) return money(calc(Number(max)));
  return '—';
}

/** Barème en lecture seule affiché dans l'espace du prestataire ou du vendeur :
 *  les lignes configurées par le responsable financier y sont reprises telles quelles. */
export function CommissionBaremeCard({
  category,
  title,
  subtitle,
}: {
  category: 'prestataires' | 'vendeurs';
  title?: string;
  subtitle?: string;
}) {
  const [rows, setRows] = useState<CommissionRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    financeApi
      .commissionRates()
      .then((res) => {
        if (!alive) return;
        const marker = category === 'prestataires' ? 'Prestataires' : 'Vendeurs';
        const list = asList(res as Record<string, unknown>[] | { items: Record<string, unknown>[] } | null);
        setRows(
          list
            .map(toCommissionRate)
            .filter((rate) => rate.sector === marker && (rate.status ?? 'active') === 'active'),
        );
        setError('');
      })
      .catch(() => {
        if (!alive) return;
        setRows([]);
        setError('Barème des commissions momentanément indisponible.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [category]);

  const isProvider = category === 'prestataires';
  return (
    <section className="card" style={{ marginTop: 16 }}>
      <div>
        <h2 style={{ marginTop: 0 }}>{title ?? `Commission — barème des ${isProvider ? 'prestataires' : 'vendeurs'}`}</h2>
        <p className="card-note">
          {subtitle ??
            'Taux et montants configurés par le responsable financier. Toute mise à jour du barème est automatiquement reprise ici.'}
        </p>
      </div>
      {loading ? <p className="card-note">Chargement du barème…</p> : null}
      {!loading && error ? <Alert kind="error">{error}</Alert> : null}
      {!loading && !error && rows.length === 0 ? (
        <Empty>Aucun taux n’est encore enregistré pour votre catégorie.</Empty>
      ) : null}
      {!loading && !error && rows.length > 0 ? (
        <DataTable
          columns={
            isProvider
              ? [
                  { key: 'numero', header: 'N°' },
                  { key: 'secteur', header: 'Secteur' },
                  { key: 'souscat', header: 'Sous-catégorie' },
                  { key: 'montant', header: 'Montant ou tranche de montant' },
                  { key: 'taux', header: 'Taux de commission' },
                ]
              : [
                  { key: 'numero', header: 'N°' },
                  { key: 'secteur', header: "Secteur d'activité" },
                  { key: 'categorie', header: 'Catégorie de produits ou services' },
                  { key: 'montant', header: 'Montant ou tranche de vente' },
                  { key: 'taux', header: 'Taux de commission' },
                  { key: 'commission', header: 'Commission correspondante' },
                ]
          }
          rows={rows.map((rate, index) => {
            const base: ReactNode[] = [
              index + 1,
              text(rate.category),
              text(rate.subcategory),
              formatAmountRange(rate.minAmount, rate.maxAmount),
              `${rate.ratePct} %`,
            ];
            if (isProvider) return base;
            return [...base, <span className="money" key={`c-${rate.id}`}>{formatCommissionRange(rate.minAmount, rate.maxAmount, rate.ratePct)}</span>];
          })}
        />
      ) : null}
    </section>
  );
}

/** En-tête unique de l'espace financier (même structure sur toutes les pages). */
export function FinancePageHead({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="cp-page-head">
      <div>
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="cp-page-head__actions">{actions}</div> : null}
    </header>
  );
}

/** Badges statistiques numérotés, cliquables, identiques aux pages opérations. */
export function FinanceBadges({
  items,
  active,
  onSelect,
  ariaLabel,
}: {
  items: FinanceBadgeItem[];
  active?: string;
  onSelect?: (key: string) => void;
  ariaLabel: string;
}) {
  return (
    <div className="ops-step-badges" role="tablist" aria-label={ariaLabel}>
      {items.map((item, index) => (
        <button
          key={item.key}
          type="button"
          role="tab"
          aria-selected={active === item.key}
          className={`cpb-step-badge cpb-step-badge--${item.tone ?? 'neutral'}${active === item.key ? ' is-active' : ''}`}
          onClick={() => onSelect?.(item.key)}
        >
          <span className="cpb-step-badge__text">
            <strong>{item.value}</strong>
            <small>{item.label}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Barre de recherche + filtres, même présentation sur toutes les pages. */
export function FinanceFilters({
  search,
  onSearch,
  onApply,
  onReset,
  children,
  placeholder = 'Référence, dossier, bénéficiaire, compte…',
}: {
  search: string;
  onSearch: (value: string) => void;
  onApply: () => void;
  onReset: () => void;
  children?: ReactNode;
  placeholder?: string;
}) {
  return (
    <div className="cp-toolbar ops-filter-bar ops-filter-bar--inline fin-filters">
      <label className="cp-field ops-filter-search">
        <span>Recherche</span>
        <div className="ops-search-line">
          <input
            className="cp-input"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onApply();
            }}
            placeholder={placeholder}
          />
          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={onApply}>
            Rechercher
          </button>
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={onReset}>
            Réinitialiser
          </button>
        </div>
      </label>
      {children}
    </div>
  );
}

/** Montant aligné, lisible en clair comme en sombre. */
export function Money({ value }: { value: unknown }) {
  return <span className="money">{money(value)}</span>;
}

export function statusLabel(value: unknown): string {
  const key = String(value ?? '');
  return STATUS_LABELS[key] ?? (key || '—');
}

/** Ligne du journal des écritures, normalisée depuis la réponse du backend. */
export interface FinanceJournalRow {
  reference: string;
  entryDate: string;
  description: string;
  sourceType: string;
  totalDebit: number;
  totalCredit: number;
  missionPublicId?: string | null;
}

/** Le journal renvoie des lignes agrégées (débit/crédit) : les totaux sont
 *  recalculés ici pour l'affichage et les graphiques, sans donnée inventée. */
export function journalRows(res: unknown): FinanceJournalRow[] {
  const list = asList(res as { items: Record<string, unknown>[] } | Record<string, unknown>[] | null);
  return list.map((row) => {
    const rawLines = String(row.lines ?? '');
    let totalDebit = 0;
    let totalCredit = 0;
    for (const part of rawLines.split('|')) {
      const match = part.trim().match(/\s(debit|credit)\s+(\d+)/i);
      if (!match) continue;
      if (match[1].toLowerCase() === 'debit') totalDebit += Number(match[2]);
      else totalCredit += Number(match[2]);
    }
    return {
      reference: String(row.entryRef ?? row.entry_ref ?? row.reference ?? '—'),
      entryDate: String(row.entryDate ?? row.entry_date ?? ''),
      description: String(row.description ?? ''),
      sourceType: String(row.sourceType ?? row.source_type ?? ''),
      totalDebit,
      totalCredit,
      missionPublicId: row.missionPublicId
        ? String(row.missionPublicId)
        : row.mission_public_id
          ? String(row.mission_public_id)
          : null,
    };
  });
}
