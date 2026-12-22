import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readableAccent } from './accent';
import { DEFAULT_READER_DISPLAY_PREFERENCES } from './readerDisplayPreferences';
import { appearancePreviewVariables, SETTINGS_PREVIEW_SAMPLES, SettingsScreen, type SettingsScreenProps } from './SettingsScreen';

const readerSettingsCss: string = readFileSync(new URL('./reader-settings.css', import.meta.url), 'utf8');

function makeProps(overrides: Partial<SettingsScreenProps> = {}): SettingsScreenProps {
  return {
    accent: '#e8a857',
    onAccent: () => undefined,
    signedIn: true,
    fontPreferences: {
      hebrew: 'assistant',
      latin: 'inter',
      heading: { hebrew: 'open-sans', latin: 'roboto-mono' },
    },
    displayPreferences: DEFAULT_READER_DISPLAY_PREFERENCES,
    recommendationDiscovery: 50,
    history: [],
    onClearHistory: () => undefined,
    onSong: () => undefined,
    onFont: () => undefined,
    onHeadingFont: () => undefined,
    onDisplaySize: () => undefined,
    onRecommendationDiscovery: () => undefined,
    onSignOut: () => undefined,
    ...overrides,
  };
}

describe('SettingsScreen appearance live preview', () => {
  it('renders a live English example song preview with current accent, fonts, sizes, and spacing', () => {
    const markup = renderToStaticMarkup(createElement(SettingsScreen, makeProps({
      accent: '#2a5cff',
      displayPreferences: {
        lyrics: 19,
        chords: 17,
        heading: 15,
        chordGap: 10,
        lineGap: 20,
        headingGap: 14,
        sectionEnd: 34,
      },
      fontPreferences: {
        hebrew: 'cousine',
        latin: 'roboto-mono',
        heading: { hebrew: 'assistant', latin: 'inter' },
      },
    })));

    const expectedAccent = readableAccent('#2a5cff');
    expect(markup).toContain('<div class="page-title"><h1>Settings</h1></div>');
    expect(markup).toContain('aria-label="Live appearance preview"');
    expect(markup).toContain(SETTINGS_PREVIEW_SAMPLES.latin.title);
    expect(markup).toContain('Paper moons above the street');
    expect(markup).toContain('>Am7</button>');
    expect(markup).toContain('song-section song-section--verse');
    expect(markup).toContain('song-section song-section--chorus');
    expect(markup).toContain('class="sheet hebrew-font-roboto-mono song-font-roboto-mono" dir="ltr"');
    expect(markup).toContain('--lyrics-font-size:19px');
    expect(markup).toContain('--chord-font-size:17px');
    expect(markup).toContain('--heading-font-size:15px');
    expect(markup).toContain('--chord-lyric-gap:10px');
    expect(markup).toContain('--line-gap:20px');
    expect(markup).toContain('--heading-gap:14px');
    expect(markup).toContain('--section-end-gap:34px');
    expect(markup).toContain(`--accent:${expectedAccent}`);
    expect(markup).toContain(`--amber-accent:${expectedAccent}`);
    expect(markup).toContain('--heading-font-family:&#x27;Inter&#x27;, Arial, sans-serif');
  });

  it('switches the live preview cleanly to RTL Hebrew with Hebrew font preferences', () => {
    const markup = renderToStaticMarkup(createElement(SettingsScreen, makeProps({
      initialPreviewScript: 'hebrew',
      fontPreferences: {
        hebrew: 'open-sans',
        latin: 'inter',
        heading: { hebrew: 'cousine', latin: 'inter' },
      },
    })));

    expect(markup).toContain(SETTINGS_PREVIEW_SAMPLES.hebrew.title);
    expect(markup).toContain('ירח של נייר מעל הרחוב');
    expect(markup).toContain('class="sheet hebrew-font-open-sans song-font-open-sans" dir="rtl"');
    expect(markup).toContain('--heading-font-family:&#x27;Cousine&#x27;, monospace');
    expect(markup).toMatch(/aria-pressed="true"[^>]*>עברית<\/button>/);
  });

  it('computes lightened accent custom properties for dark colors', () => {
    const vars = appearancePreviewVariables('#000000', DEFAULT_READER_DISPLAY_PREFERENCES, 'inter') as Record<string, string>;
    expect(vars['--accent']).toBe(readableAccent('#000000'));
    expect(vars['--accent']).not.toBe('#000000');
    expect(vars['--amber-bright']).toBe(vars['--accent']);
    expect(vars['--lyrics-font-size']).toBe(`${DEFAULT_READER_DISPLAY_PREFERENCES.lyrics}px`);
  });

  it('uses a stacked sticky preview on mobile and a side-by-side grid on desktop', () => {
    expect(readerSettingsCss).toMatch(/\.settings-preview-column\s*\{[^}]*position:\s*sticky;/);
    expect(readerSettingsCss).toMatch(/\.settings-preview-surface\s*\{[^}]*max-height:\s*min\(36dvh,\s*260px\);[^}]*overflow-y:\s*auto;[^}]*overflow-x:\s*hidden;/);
    expect(readerSettingsCss).toMatch(
      /@media \(min-width: 960px\)\s*\{[\s\S]*\.settings-appearance-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(360px,\s*460px\);/,
    );
    expect(readerSettingsCss).toMatch(
      /@media \(min-width: 960px\)\s*\{[\s\S]*\.settings-preview-toggle\s*\{\s*display:\s*none;\s*\}/,
    );
  });
});
