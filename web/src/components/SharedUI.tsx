/** Shared controls and feedback used across the app. */
import { useEffect, useState } from 'react';
import { SearchIcon, BackIcon, CloseIcon } from './icons';
import { loadSearchHistory, removeSearch, saveSearchHistory } from '../lib/search/searchHistory';

/** Recent searches belong in the open search field, and only while it is empty. */
export function recentSearchMenuVisible(focused: boolean, value: string, count: number): boolean {
  return focused && !value.trim() && count > 0;
}

export function SearchField({ id, label, placeholder, value, onChange, className, clearLabel, recent = false }: { id?: string; label: string; placeholder: string; value: string; onChange: (value: string) => void; className: string; clearLabel?: string; recent?: boolean }) {
  const [focused, setFocused] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  useEffect(() => {
    if (!recent) return;
    const refresh = () => setHistory(loadSearchHistory());
    refresh();
    window.addEventListener('chords:search-history', refresh);
    return () => window.removeEventListener('chords:search-history', refresh);
  }, [recent]);
  const menuOpen = recent && recentSearchMenuVisible(focused, value, history.length);
  return <span className={`${className} search-field`}>
    <SearchIcon />
    <input id={id} type="search" aria-label={label} placeholder={placeholder} value={value} aria-expanded={recent ? menuOpen : undefined} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onKeyDown={event => { if (event.key === 'Escape') setFocused(false); }} onChange={event => onChange(event.currentTarget.value)} />
    {clearLabel && value && <button type="button" aria-label={clearLabel} onClick={() => onChange('')}><CloseIcon /></button>}
    {menuOpen && <div className="search-history-menu" role="group" aria-label="Recent searches" onMouseDown={event => event.preventDefault()}>
      <div><span>Recent</span><button type="button" onClick={() => saveSearchHistory([])}>Clear</button></div>
      {history.map(term => <div key={term}><button type="button" onClick={() => { onChange(term); setFocused(false); }}>{term}</button><button type="button" aria-label={`Remove ${term} from search history`} onClick={() => saveSearchHistory(removeSearch(loadSearchHistory(), term))}>×</button></div>)}
    </div>}
  </span>;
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

/** Section title used by song lists, with an optional loading or progress status. */
export function SectionHead({ id, title, status }: { id?: string; title: string; status?: string }) {
  return <div className="section-head"><h2 id={id}>{title}</h2>{status && <i role="status">{status}</i>}</div>;
}
