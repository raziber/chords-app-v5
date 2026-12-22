import { useId } from 'react';

/** Device-local accent preference and accessible colors for the dark interface. */
export const DEFAULT_ACCENT = '#e8a857';
const replacedDefaultAccent = '#d9b77a';
export const ACCENT_STORAGE_KEY = 'chords.settings.accent';
const validColor = (value: string | null): value is string => Boolean(value && /^#[0-9a-f]{6}$/i.test(value));

export function loadAccent(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): string {
  try { const value = storage?.getItem(ACCENT_STORAGE_KEY) ?? null; if (value?.toLowerCase() === replacedDefaultAccent) return DEFAULT_ACCENT; return validColor(value) ? value : DEFAULT_ACCENT; }
  catch { return DEFAULT_ACCENT; }
}

/** Lighten dark selections so accent text and dark text on filled controls remain legible. */
export function readableAccent(value: string): string {
  const color = validColor(value) ? value : DEFAULT_ACCENT;
  const rgb = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16));
  const luminance = (channels: number[]) => channels.reduce((sum, channel, index) => {
    const c = channel / 255;
    return sum + [0.2126, 0.7152, 0.0722][index] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
  let adjusted = rgb;
  for (let amount = 0; luminance(adjusted) < 0.34 && amount < 1; amount += 0.01) adjusted = rgb.map(channel => Math.round(channel + (255 - channel) * amount));
  return `#${adjusted.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
}

export function accentCssVariables(value: string): Record<string, string> {
  const effectiveAccent = readableAccent(value);
  return {
    '--accent': effectiveAccent,
    '--amber-accent': effectiveAccent,
    '--amber-bright': effectiveAccent.toLowerCase() === DEFAULT_ACCENT ? '#f0b86e' : effectiveAccent,
    '--accent-muted': `color-mix(in srgb, ${effectiveAccent} 85%, white)`,
    '--accent-border': `color-mix(in srgb, ${effectiveAccent} 55%, #08090c)`,
    '--accent-surface': `color-mix(in srgb, ${effectiveAccent} 16%, #14171f)`,
  };
}

export function applyAccent(value: string): void {
  for (const [name, cssValue] of Object.entries(accentCssVariables(value))) {
    document.documentElement.style.setProperty(name, cssValue);
  }
  try { localStorage.setItem(ACCENT_STORAGE_KEY, value); } catch { /* The color still works for this session. */ }
}

export function AccentSetting({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  return <div className="setting accent-setting"><label htmlFor={id}><strong>Accent color</strong></label><small>Saved on this device. Dark colors are lightened for readability.</small><div><input id={id} type="color" value={value} onChange={event => onChange(event.currentTarget.value)}/><button type="button" onClick={() => onChange(DEFAULT_ACCENT)}>Reset</button></div></div>;
}
