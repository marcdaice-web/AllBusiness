// Composants UI de base — HTML5 sémantique, sans bibliothèque extérieure.
import type { ReactNode } from 'react';
import { BADGE_TONES } from '../../common/format';
import './ui.css';

/* ---------- Button ---------- */
export function Button({
  children, onClick, type = 'button', variant = 'primary', disabled, title, className,
}: {
  children: ReactNode; onClick?: () => void; type?: 'button' | 'submit';
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; disabled?: boolean; title?: string; className?: string;
}) {
  return (
    <button type={type} onClick={onClick} disabled={disabled} title={title} className={`btn btn--${variant}${className ? ' ' + className : ''}`}>
      {children}
    </button>
  );
}

/* ---------- Input (label + erreur) ---------- */
export function Input({
  label, value, onChange, type = 'text', required, placeholder, error, name, autoComplete,
}: {
  label: string; value: string; onChange: (value: string) => void; type?: string;
  required?: boolean; placeholder?: string; error?: string; name?: string; autoComplete?: string;
}) {
  const id = `field-${name ?? label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className={`field ${error ? 'field--error' : ''}`}>
      <label htmlFor={id}>{label}{required ? ' *' : ''}</label>
      <input
        id={id} name={name} type={type} value={value} required={required} placeholder={placeholder}
        autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)}
      />
      {error ? <span className="field__error">{error}</span> : null}
    </div>
  );
}

export function Textarea({
  label, value, onChange, required, placeholder, rows = 4,
}: {
  label: string; value: string; onChange: (value: string) => void; required?: boolean; placeholder?: string; rows?: number;
}) {
  const id = `field-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}{required ? ' *' : ''}</label>
      <textarea id={id} value={value} required={required} placeholder={placeholder} rows={rows} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/* ---------- Select ---------- */
export function Select<T extends string>({
  label, value, onChange, options, allowEmpty, emptyLabel,
}: {
  label: string; value: T | ''; onChange: (value: T | '') => void;
  options: { value: T; label: string }[]; allowEmpty?: boolean; emptyLabel?: string;
}) {
  const id = `field-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T | '')}>
        {allowEmpty ? <option value="">{emptyLabel ?? 'Tous'}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

/* ---------- Badge de statut ---------- */
export function Badge({ status, label }: { status: string; label?: string }) {
  const tone = BADGE_TONES[status] ?? 'neutral';
  return <span className={`badge badge--${tone}`}>{label ?? status}</span>;
}

/* ---------- Alert ---------- */
export function Alert({ kind = 'info', children }: { kind?: 'info' | 'success' | 'warning' | 'error'; children: ReactNode }) {
  return <div className={`alert alert--${kind}`} role="alert">{children}</div>;
}

/* ---------- Spinner ---------- */
export function Spinner({ label = 'Chargement…' }: { label?: string }) {
  return <div className="spinner" role="status" aria-live="polite"><span aria-hidden="true" />{label}</div>;
}

/* ---------- Empty state ---------- */
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty-state">{children}</div>;
}

/* ---------- Modal ---------- */
export function Modal({
  open, title, onClose, children,
}: {
  open: boolean; title: string; onClose: () => void; children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal__backdrop" onClick={onClose} />
      <div className="modal__panel">
        <header className="modal__header">
          <h2>{title}</h2>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Fermer">×</button>
        </header>
        <div className="modal__body">{children}</div>
      </div>
    </div>
  );
}

/* ---------- DataTable simple ---------- */
export function DataTable({
  columns, rows, renderActions,
}: {
  columns: { key: string; header: string }[];
  rows: ReactNode[][];
  renderActions?: (row: ReactNode[]) => ReactNode;
}) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((c) => <th key={c.key}>{c.header}</th>)}
            {renderActions ? <th className="table-actions-head">Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                // `data-label` : libellé de colonne repris en carte sur mobile.
                <td key={j} data-label={columns[j]?.header}>{cell}</td>
              ))}
              {renderActions ? <td className="table-actions">{renderActions(row)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- En-tête de page ---------- */
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle ? <p className="page-header__subtitle">{subtitle}</p> : null}
      </div>
      <div className="page-header__actions">{children}</div>
    </header>
  );
}
