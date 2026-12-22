/**
 * Application settings screen with a real-time song appearance preview.
 *
 * The live preview renders with the shared reader sheet and `SongLines`
 * components so accent color, script fonts, text sizes, and spacing sliders
 * immediately reflect how song sheets will look on mobile and desktop.
 */
import { useState, type CSSProperties } from 'react';
import { AccentSetting, readableAccent } from './accent';
import { isDemo } from './api';
import {
  fontOptions,
  songFontFamily,
  type FontPreferences,
  type FontScript,
  type SongFont,
} from './hebrewFont';
import {
  READER_HEADING_RANGE,
  READER_SIZE_RANGE,
  READER_SPACING_RANGES,
  type ReaderDisplayPreferences,
  type ReaderSpacing,
} from './readerDisplayPreferences';
import { SongLines } from './song-page/SongLines';
import { songSectionClass } from './song-page/sectionStyle';
import type { Song, SongSection } from './types';
import './song-page/song-page.css';
import './song-page/hebrew-font.css';
import './reader-settings.css';

type PreviewSongSample = {
  title: string;
  artist: string;
  key: string;
  sourceFont: SongFont;
  sections: SongSection[];
};

export const SETTINGS_PREVIEW_SAMPLES: Record<FontScript, PreviewSongSample> = {
  latin: {
    title: 'Paper Moons',
    artist: 'Example song',
    key: 'Am',
    sourceFont: 'roboto-mono',
    sections: [
      {
        name: 'Verse',
        lines: [
          {
            type: 'chords',
            chords: [
              { chord: 'Am7', position: 0 },
              { chord: 'F', position: 12 },
            ],
          },
          { type: 'lyrics', text: 'Paper moons above the street' },
          {
            type: 'chords',
            chords: [
              { chord: 'C', position: 0 },
              { chord: 'G', position: 15 },
            ],
          },
          { type: 'lyrics', text: 'A quiet rhythm finds its feet' },
        ],
      },
      {
        name: 'Chorus',
        lines: [
          {
            type: 'chords',
            chords: [
              { chord: 'F', position: 0 },
              { chord: 'C', position: 9 },
              { chord: 'G', position: 16 },
            ],
          },
          { type: 'lyrics', text: 'We turn the room into a song' },
        ],
      },
    ],
  },
  hebrew: {
    title: 'ירח של נייר',
    artist: 'שיר לדוגמה',
    key: 'Am',
    sourceFont: 'cousine',
    sections: [
      {
        name: 'בית',
        lines: [
          {
            type: 'chords',
            chords: [
              { chord: 'Am', position: 0 },
              { chord: 'F', position: 12 },
            ],
          },
          { type: 'lyrics', text: 'ירח של נייר מעל הרחוב' },
          {
            type: 'chords',
            chords: [
              { chord: 'C', position: 0 },
              { chord: 'G', position: 14 },
            ],
          },
          { type: 'lyrics', text: 'וקצב שקט מוצא את הטוב' },
        ],
      },
      {
        name: 'פזמון',
        lines: [
          {
            type: 'chords',
            chords: [
              { chord: 'F', position: 0 },
              { chord: 'C', position: 10 },
              { chord: 'G', position: 18 },
            ],
          },
          { type: 'lyrics', text: 'הופכים את החדר לשיר אחד' },
        ],
      },
    ],
  },
};

export type SettingsScreenProps = {
  accent: string;
  onAccent: (value: string) => void;
  signedIn: boolean;
  fontPreferences: FontPreferences;
  displayPreferences: ReaderDisplayPreferences;
  recommendationDiscovery: number;
  history: Song[];
  onClearHistory: () => void;
  onSong: (song: Song) => void;
  onFont: (script: FontScript, value: SongFont) => void;
  onHeadingFont: (script: FontScript, value: SongFont) => void;
  onDisplaySize: (kind: keyof ReaderDisplayPreferences, value: number) => void;
  onRecommendationDiscovery: (value: number) => void;
  onSignOut: () => void;
  initialPreviewScript?: FontScript;
};

/** Builds inline CSS custom properties so the preview updates in real time. */
export function appearancePreviewVariables(
  accent: string,
  displayPreferences: ReaderDisplayPreferences,
  headingFont: SongFont,
): CSSProperties {
  const effectiveAccent = readableAccent(accent);
  return {
    '--lyrics-font-size': `${displayPreferences.lyrics}px`,
    '--chord-font-size': `${displayPreferences.chords}px`,
    '--chord-lyric-gap': `${displayPreferences.chordGap}px`,
    '--line-gap': `${displayPreferences.lineGap}px`,
    '--heading-gap': `${displayPreferences.headingGap}px`,
    '--section-end-gap': `${displayPreferences.sectionEnd}px`,
    '--heading-font-size': `${displayPreferences.heading}px`,
    '--heading-font-family': songFontFamily[headingFont],
    '--accent': effectiveAccent,
    '--amber-accent': effectiveAccent,
    '--amber-bright': effectiveAccent,
    '--accent-muted': `color-mix(in srgb, ${effectiveAccent} 85%, white)`,
    '--accent-border': `color-mix(in srgb, ${effectiveAccent} 55%, #08090c)`,
    '--accent-surface': `color-mix(in srgb, ${effectiveAccent} 16%, #14171f)`,
  } as CSSProperties;
}

export function SettingsScreen({
  accent,
  onAccent,
  signedIn,
  fontPreferences,
  displayPreferences,
  recommendationDiscovery,
  history,
  onClearHistory,
  onSong,
  onFont,
  onHeadingFont,
  onDisplaySize,
  onRecommendationDiscovery,
  onSignOut,
  initialPreviewScript = 'latin',
}: SettingsScreenProps) {
  const [previewScript, setPreviewScript] = useState<FontScript>(initialPreviewScript);
  const [previewCollapsed, setPreviewCollapsed] = useState(false);

  const sample = SETTINGS_PREVIEW_SAMPLES[previewScript];
  const direction = previewScript === 'hebrew' ? 'rtl' : 'ltr';
  const activeSongFont = fontPreferences[previewScript];
  const activeHeadingFont = fontPreferences.heading[previewScript];
  const previewStyle = appearancePreviewVariables(accent, displayPreferences, activeHeadingFont);

  const handleFontChange = (script: FontScript, value: SongFont) => {
    setPreviewScript(script);
    onFont(script, value);
  };

  const handleHeadingFontChange = (script: FontScript, value: SongFont) => {
    setPreviewScript(script);
    onHeadingFont(script, value);
  };

  return (
    <div className="settings">
      <div className="page-title">
        <h1>Settings</h1>
      </div>

      <section className="settings-appearance" aria-labelledby="settings-appearance-title">
        <div className="settings-section-bar">
          <h2 id="settings-appearance-title">Appearance</h2>
        </div>
        <div className="settings-appearance-layout">
          <aside
            className={`settings-preview-column${previewCollapsed ? ' is-collapsed' : ''}`}
            aria-label="Live appearance preview"
          >
            <div className="settings-preview-card" style={previewStyle}>
              <div className="settings-preview-toolbar">
                <div className="settings-preview-heading">
                  <span className="settings-preview-eyebrow">Live preview</span>
                  <strong>{sample.title}</strong>
                </div>
                <div className="settings-preview-controls">
                  <div
                    className="settings-preview-script"
                    role="group"
                    aria-label="Preview language"
                  >
                    <button
                      type="button"
                      className={previewScript === 'latin' ? 'is-active' : ''}
                      aria-pressed={previewScript === 'latin'}
                      onClick={() => setPreviewScript('latin')}
                    >
                      English
                    </button>
                    <button
                      type="button"
                      className={previewScript === 'hebrew' ? 'is-active' : ''}
                      aria-pressed={previewScript === 'hebrew'}
                      onClick={() => setPreviewScript('hebrew')}
                    >
                      עברית
                    </button>
                  </div>
                  <button
                    type="button"
                    className="settings-preview-toggle"
                    aria-expanded={!previewCollapsed}
                    onClick={() => setPreviewCollapsed((collapsed) => !collapsed)}
                  >
                    {previewCollapsed ? 'Show' : 'Hide'}
                  </button>
                </div>
              </div>
              {!previewCollapsed && (
                <div className="settings-preview-surface">
                  <div className="settings-preview-song-meta" dir={direction}>
                    <span>{sample.artist}</span>
                    <span className="meta-badge">{sample.key}</span>
                  </div>
                  <div
                    className={`sheet hebrew-font-${activeSongFont} song-font-${activeSongFont}`}
                    dir={direction}
                    style={previewStyle}
                  >
                    {sample.sections.map((section, index) => (
                      <section
                        key={`${previewScript}-${section.name}-${index}`}
                        className={songSectionClass(section.name)}
                      >
                        <h3 className="song-section-label">
                          <span>{section.name}</span>
                        </h3>
                        <SongLines
                          lines={section.lines}
                          steps={0}
                          choose={() => undefined}
                          rtl={direction === 'rtl'}
                          songFont={activeSongFont}
                          sourceFont={sample.sourceFont}
                          lyricSize={displayPreferences.lyrics}
                          chordSize={displayPreferences.chords}
                        />
                      </section>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>

          <div className="settings-appearance-controls">
            <AccentSetting value={accent} onChange={onAccent} />
            <FontSetting
              id="hebrew-font"
              label="Hebrew lyrics font"
              hint="Only fonts compatible with Hebrew song sheets are shown."
              script="hebrew"
              value={fontPreferences.hebrew}
              onChange={(value) => handleFontChange('hebrew', value)}
            />
            <FontSetting
              id="latin-font"
              label="English lyrics font"
              hint="Only fonts compatible with English song sheets are shown."
              script="latin"
              value={fontPreferences.latin}
              onChange={(value) => handleFontChange('latin', value)}
            />
            <FontSetting
              id="hebrew-heading-font"
              label="Hebrew section title font"
              hint="Used for section names in Hebrew songs."
              script="hebrew"
              value={fontPreferences.heading.hebrew}
              onChange={(value) => handleHeadingFontChange('hebrew', value)}
            />
            <FontSetting
              id="latin-heading-font"
              label="English section title font"
              hint="Used for section names in English songs."
              script="latin"
              value={fontPreferences.heading.latin}
              onChange={(value) => handleHeadingFontChange('latin', value)}
            />
            <ReaderSizeSetting
              kind="lyrics"
              value={displayPreferences.lyrics}
              onChange={(value) => onDisplaySize('lyrics', value)}
            />
            <ReaderSizeSetting
              kind="chords"
              value={displayPreferences.chords}
              onChange={(value) => onDisplaySize('chords', value)}
            />
            <ReaderSizeSetting
              kind="heading"
              value={displayPreferences.heading}
              onChange={(value) => onDisplaySize('heading', value)}
            />
            <ReaderSpacingSetting
              kind="chordGap"
              value={displayPreferences.chordGap}
              onChange={(value) => onDisplaySize('chordGap', value)}
            />
            <ReaderSpacingSetting
              kind="lineGap"
              value={displayPreferences.lineGap}
              onChange={(value) => onDisplaySize('lineGap', value)}
            />
            <ReaderSpacingSetting
              kind="headingGap"
              value={displayPreferences.headingGap}
              onChange={(value) => onDisplaySize('headingGap', value)}
            />
            <ReaderSpacingSetting
              kind="sectionEnd"
              value={displayPreferences.sectionEnd}
              onChange={(value) => onDisplaySize('sectionEnd', value)}
            />
          </div>
        </div>
      </section>

      <div className="settings-secondary">
        <RecommendationSetting
          value={recommendationDiscovery}
          onChange={onRecommendationDiscovery}
        />
        <div className="setting">
          <div className="setting-heading">
            <strong>Recently played</strong>
            {history.length > 0 && (
              <button type="button" onClick={onClearHistory}>
                Clear
              </button>
            )}
          </div>
          <small>Opened songs are saved on this device.</small>
          {history.length ? (
            <div className="settings-history">
              {history.map((item, index) => (
                <button
                  type="button"
                  key={`${item.id}-${item.source_url}-${index}`}
                  onClick={() => onSong(item)}
                >
                  <strong>{item.title}</strong>
                  <small>{item.artist}</small>
                </button>
              ))}
            </div>
          ) : (
            <small>No recently played songs yet.</small>
          )}
        </div>
        <div className="setting">
          <strong>{isDemo ? 'Demo mode' : signedIn ? 'Signed in' : 'Not signed in'}</strong>
          <small>
            {isDemo
              ? 'Songs and playlists are saved only in this browser.'
              : 'Your sign-in is stored on this device and may occasionally need to be renewed.'}
          </small>
          {signedIn && (
            <button type="button" className="primary" onClick={onSignOut}>
              Sign out
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function FontSetting({
  id,
  label,
  hint,
  script,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  script: FontScript;
  value: SongFont;
  onChange: (value: SongFont) => void;
}) {
  return (
    <div className="setting">
      <label htmlFor={id}>
        <strong>{label}</strong>
      </label>
      <small>{hint}</small>
      <select
        id={id}
        className="font-select"
        value={value}
        onChange={(event) => onChange(event.target.value as SongFont)}
      >
        {fontOptions[script].map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function ReaderSizeSetting({
  kind,
  value,
  onChange,
}: {
  kind: 'lyrics' | 'chords' | 'heading';
  value: number;
  onChange: (value: number) => void;
}) {
  const range = kind === 'heading' ? READER_HEADING_RANGE : READER_SIZE_RANGE;
  const label =
    kind === 'lyrics'
      ? 'Lyrics & text size'
      : kind === 'heading'
        ? 'Section title size'
        : 'Chord size';
  return (
    <div className="setting reader-size-setting">
      <div>
        <label htmlFor={`${kind}-size`}>
          <strong>{label}</strong>
        </label>
        <output htmlFor={`${kind}-size`}>{value}px</output>
      </div>
      <input
        id={`${kind}-size`}
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
    </div>
  );
}

function ReaderSpacingSetting({
  kind,
  value,
  onChange,
}: {
  kind: ReaderSpacing;
  value: number;
  onChange: (value: number) => void;
}) {
  const range = READER_SPACING_RANGES[kind];
  return (
    <div className="setting reader-size-setting">
      <div>
        <label htmlFor={`${kind}-spacing`}>
          <strong>{range.label}</strong>
        </label>
        <output htmlFor={`${kind}-spacing`}>{value}px</output>
      </div>
      <input
        id={`${kind}-spacing`}
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
    </div>
  );
}

function RecommendationSetting({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="setting recommendation-setting">
      <label htmlFor="recommendation-discovery">
        <strong>Recommendation style</strong>
      </label>
      <small>Choose whether suggestions lean familiar or help you discover something new.</small>
      <div>
        <span>Familiar</span>
        <input
          id="recommendation-discovery"
          aria-label="Recommendation discovery preference"
          type="range"
          min="0"
          max="100"
          step="10"
          value={value}
          onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
        />
        <span>Discovery</span>
      </div>
    </div>
  );
}
