/** Shared controls and feedback used across the app. */
import { SearchIcon, BackIcon, CloseIcon } from './icons';

export function SearchField({ id, label, placeholder, value, onChange, className, clearLabel }: { id?: string; label: string; placeholder: string; value: string; onChange: (value: string) => void; className: string; clearLabel?: string }) {
  return <span className={className}><SearchIcon /><input id={id} type="search" aria-label={label} placeholder={placeholder} value={value} onChange={event => onChange(event.currentTarget.value)} />{clearLabel && value && <button type="button" aria-label={clearLabel} onClick={() => onChange('')}><CloseIcon /></button>}</span>;
}
export function BackButton({ onClick, children }: { onClick?: () => void; children: string }) {
  return <button type="button" className="back-button" onClick={onClick}><BackIcon /><span>{children}</span></button>;
}
export function ErrorMessage({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="screen-error" role="alert"><span>{message}</span>{onRetry && <button type="button" onClick={onRetry}>Retry</button>}</div>;
}
export function CloseButton({ onClick, label }: { onClick: () => void; label: string }) {
  return <button type="button" className="close" onClick={onClick} aria-label={label}><CloseIcon /></button>;
}
