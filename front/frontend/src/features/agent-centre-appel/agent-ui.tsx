// Petits composants partagés par les pages de l'espace agent du centre d'appels.
// Ils reprennent les classes `cp-*` du layout pour rester cohérents en clair/sombre.
import type { ReactNode } from 'react';
import { Inbox, SearchX } from 'lucide-react';
import { BADGE_TONES, statusLabel } from '../../common/format';

export function AgentPageHead({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="cp-page-head">
      <div>
        {eyebrow ? <div className="cp-page-head__eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="cp-page-head__actions">{actions}</div> : null}
    </header>
  );
}

export function AgentStat({
  icon,
  label,
  value,
  foot,
  tone = 'accent',
  tag,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  foot?: ReactNode;
  tone?: 'accent' | 'ok' | 'warn' | 'danger';
  tag?: ReactNode;
  onClick?: () => void;
}) {
  const content = (
    <>
      <div className="cp-stat__top">
        <span className="cp-stat__icon">{icon}</span>
        {tag ? <span className="cp-stat__tag">{tag}</span> : null}
      </div>
      <div className="cp-stat__value">{value}</div>
      <div className="cp-stat__label">{label}</div>
      {foot ? <div className="cp-stat__foot">{foot}</div> : null}
    </>
  );
  const className = `cp-stat${tone === 'accent' ? '' : ` cp-stat--${tone}`}`;
  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick}>
        {content}
      </button>
    );
  }
  return <article className={className}>{content}</article>;
}

export function StatusPill({ status, label }: { status: string; label?: string }) {
  const tone = BADGE_TONES[status] ?? 'neutral';
  return <span className={`cp-badge cp-badge--${tone === 'success' ? 'success' : tone}`}>{label ?? statusLabel('other', status)}</span>;
}

const USER_STATUS_LABELS: Record<string, string> = {
  active: 'Actif',
  suspended: 'Suspendu',
  pending_verification: 'En attente de vérification',
  deleted: 'Supprimé',
};

export function userStatusLabel(status: string): string {
  return USER_STATUS_LABELS[status] ?? status;
}

export function ClientTypePill({ type }: { type?: string | null }) {
  const company = type === 'company' || type === 'client_company';
  return (
    <span className={`cp-badge cp-badge--${company ? 'info' : 'neutral'}`}>
      {company ? 'Entreprise' : 'Particulier'}
    </span>
  );
}

export function AgentSpinner({ label }: { label: string }) {
  return (
    <div className="cp-spinner" role="status">
      <i aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function AgentEmpty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="cp-empty">
      <Inbox size={30} />
      <strong>{title}</strong>
      {hint ? <span>{hint}</span> : null}
    </div>
  );
}

export function AgentNoResult() {
  return (
    <div className="cp-empty">
      <SearchX size={28} />
      <strong>Aucun résultat</strong>
      <span>Modifiez les filtres ou réinitialisez la recherche.</span>
    </div>
  );
}

export function clientDisplayName(u: {
  firstName?: string | null;
  lastName?: string | null;
  businessName?: string | null;
  email?: string | null;
  clientFirstName?: string | null;
  clientLastName?: string | null;
  clientAccountType?: string | null;
}): string {
  const person = `${u.firstName ?? u.clientFirstName ?? ''} ${u.lastName ?? u.clientLastName ?? ''}`.trim();
  return u.businessName || person || u.email || 'Client';
}

/** Statuts de demande affichés dans les filtres du centre d'appels. */
export const REQUEST_STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Tous les statuts' },
  { value: 'submitted', label: 'Soumise' },
  { value: 'in_review', label: 'En examen' },
  { value: 'assigned', label: 'Affectée' },
  { value: 'mission_created', label: 'Mission créée' },
  { value: 'closed', label: 'Fermée' },
  { value: 'cancelled', label: 'Annulée' },
];
