// Composants et utilitaires partagés de l'espace Client particulier.
import type { ReactNode } from 'react';
import { X, type LucideIcon } from 'lucide-react';
import { BADGE_TONES, formatDate, formatDateTime, formatFcfa, statusLabel } from '../../common/format';

export { formatDate, formatDateTime, formatFcfa };

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export function toneFor(status: string | null | undefined): Tone {
  return BADGE_TONES[status ?? ''] ?? 'neutral';
}

export function labelFor(kind: 'mission' | 'request' | 'payment' | 'kyc' | 'other', status: string): string {
  if (kind === 'other') {
    const map: Record<string, string> = {
      open: 'Ouverte', in_progress: 'En cours', resolved: 'Résolue', closed: 'Fermée',
      paid: 'Payé', initiated: 'Initié', pending: 'En attente', confirmed: 'Confirmé',
      failed: 'Échec', cancelled: 'Annulé', refunded: 'Remboursé', reconciled: 'Rapproché',
      awaiting_documents: 'Compléments demandés', approved: 'Validé', rejected: 'Refusé',
      in_review: 'En cours de vérification', submitted: 'Soumise', assigned: 'Affectée',
      mission_created: 'Mission créée', published: 'Publié',
    };
    return map[status] ?? status;
  }
  return statusLabel(kind, status);
}

/** Nom affichable et initiales fiables : jamais d'avatar vide. */
export function displayName(user: {
  firstName?: string | null;
  lastName?: string | null;
  businessName?: string | null;
  email?: string | null;
  phone?: string | null;
} | null | undefined): string {
  if (!user) return 'Client ALL BUSINESS';
  const person = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
  return user.businessName?.trim() || person || user.email?.split('@')[0] || user.phone || 'Client ALL BUSINESS';
}

export function initialsOf(user: {
  firstName?: string | null;
  lastName?: string | null;
  businessName?: string | null;
  email?: string | null;
  phone?: string | null;
} | null | undefined): string {
  if (!user) return 'AB';
  const first = (user.firstName ?? '').trim();
  const last = (user.lastName ?? '').trim();
  const direct = `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  if (direct.trim()) return direct;
  const source = user.businessName?.trim() || user.email?.split('@')[0] || user.phone || '';
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  const derived = parts.slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase();
  return derived || 'AB';
}

export function StatusBadge({ status, label, tone }: { status?: string; label?: string; tone?: Tone }) {
  // Use info tone (blue) for all badges to maintain consistency, except danger
  const finalTone = tone && tone !== 'neutral' && tone !== 'info' ? 'info' : tone ?? toneFor(status);
  return <span className={`cp-badge cp-badge--${finalTone}`}>{label ?? (status ? labelFor('other', status) : '—')}</span>;
}

export function CAlert({ kind = 'info', children }: { kind?: 'info' | 'success' | 'warning' | 'error'; children: ReactNode }) {
  return <div className={`cp-alert cp-alert--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function CEmpty({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <div className="cp-empty">
      {Icon ? <Icon size={30} /> : null}
      <span>{children}</span>
    </div>
  );
}

export function CSpinner({ label = 'Chargement…' }: { label?: string }) {
  return <div className="cp-spinner"><i /> {label}</div>;
}

export function CPageHead({
  eyebrow,
  title,
  subtitle,
  actions,
  leading,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  leading?: ReactNode;
}) {
  return (
    <header className="cp-page-head">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        {leading ? <div className="cp-page-head__leading">{leading}</div> : null}
        <div>
          {eyebrow ? <div className="cp-page-head__eyebrow">{eyebrow}</div> : null}
          <h1>{title}</h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="cp-page-head__actions">{actions}</div> : null}
    </header>
  );
}

export function CPanel({
  title,
  subtitle,
  action,
  children,
  className = '',
  bodyClassName = 'cp-card__body',
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`cp-card ${className}`}>
      {title || action ? (
        <div className="cp-card__head">
          <div>
            {title ? <h2>{title}</h2> : null}
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function CStat({
  icon: Icon,
  label,
  value,
  foot,
  tone = 'info',
  tag,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  foot?: string;
  tone?: 'info' | 'accent' | 'ok' | 'warn' | 'danger';
  tag?: string;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`cp-stat cp-stat--${tone}`}
      onClick={onClick}
      style={onClick ? undefined : { cursor: 'default' }}
    >
      <div className="cp-stat__top">
        <span className="cp-stat__icon"><Icon size={18} /></span>
        {tag ? <span className="cp-stat__tag">{tag}</span> : null}
      </div>
      <div className="cp-stat__value">{value}</div>
      <div className="cp-stat__label">{label}</div>
      {foot ? <div className="cp-stat__foot">{foot}</div> : null}
    </Tag>
  );
}

export function CModal({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg';
}) {
  if (!open) return null;
  return (
    <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className={`cp-modal${size === 'lg' ? ' cp-modal--lg' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="cp-modal__head">
          <div>
            <h2>{title}</h2>
            {subtitle ? <small>{subtitle}</small> : null}
          </div>
          <button type="button" className="cp-modal__close" onClick={onClose} aria-label="Fermer"><X size={16} /></button>
        </header>
        <div className="cp-modal__body">{children}</div>
        {footer ? <footer className="cp-modal__foot">{footer}</footer> : null}
      </section>
    </div>
  );
}

export function CMobileCard({
  reference,
  title,
  meta,
  badge,
  action,
}: {
  reference: string;
  title: string;
  meta: ReactNode;
  badge?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <article className="cp-mobile-card">
      <div className="cp-mobile-card__top">
        <div>
          <div className="cp-mobile-card__ref">{reference}</div>
          <div className="cp-mobile-card__title">{title}</div>
        </div>
        {badge}
      </div>
      <div className="cp-mobile-card__meta">{meta}</div>
      {action ? <div className="cp-mobile-card__foot">{action}</div> : null}
    </article>
  );
}

export function ProviderAvatar({ name, index = 0 }: { name: string; index?: number }) {
  return (
    <span className={`cp-provider-avatar${index % 3 === 1 ? ' cp-provider-avatar--alt' : index % 3 === 2 ? ' cp-provider-avatar--alt2' : ''}`} aria-hidden="true">
      {initialsOf({ businessName: name })}
    </span>
  );
}

export function errorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string') {
    return (err as { message: string }).message;
  }
  return fallback;
}
