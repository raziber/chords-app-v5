import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DESKTOP_METRONOME_QUERY,
  isMetronomeActive,
  Metronome,
  metronomePresentationForMatches,
  shouldCloseMetronomePanelOnEscape,
  WIDE_DESKTOP_RAIL_QUERY,
} from './Metronome';
import { DEFAULT_BPM, normalizeBpm, songBpm, tapTempo } from './tempo';

describe('normalizeBpm', () => {
  it('uses valid tempo and keeps manual values within the playable range', () => {
    expect(normalizeBpm(92.4)).toBe(92);
    expect(normalizeBpm(12)).toBe(30);
    expect(normalizeBpm(500)).toBe(300);
    expect(normalizeBpm(undefined)).toBe(DEFAULT_BPM);
  });
});

describe('songBpm', () => {
  it('keeps a usable original tempo and rejects missing provider values', () => {
    expect(songBpm(92)).toBe(92);
    expect(songBpm(0)).toBeUndefined();
    expect(songBpm(undefined)).toBeUndefined();
  });
});

describe('tapTempo', () => {
  it('estimates BPM from repeated taps and smooths the recent sequence', () => {
    let result = tapTempo([], 1_000);
    result = tapTempo(result.taps, 1_500);
    result = tapTempo(result.taps, 2_010);
    expect(result.bpm).toBe(119);
  });

  it('starts a new sequence after a pause', () => {
    expect(tapTempo([1_000, 1_500], 4_000)).toEqual({ taps: [4_000] });
  });
});

describe('Metronome presentation', () => {
  it('maps the wide-desktop rail, desktop sidebar panel, and mobile modal breakpoints', () => {
    expect(DESKTOP_METRONOME_QUERY).toBe('(min-width: 768px)');
    expect(WIDE_DESKTOP_RAIL_QUERY).toBe('(min-width: 1024px)');
    expect(metronomePresentationForMatches(true)).toBe('panel');
    expect(metronomePresentationForMatches(true, false)).toBe('panel');
    expect(metronomePresentationForMatches(true, true)).toBe('rail');
    expect(metronomePresentationForMatches(false)).toBe('modal');
  });

  it('renders nothing while closed in modal, side-panel, or rail mode', () => {
    for (const presentation of ['modal', 'panel', 'rail'] as const) {
      const markup = renderToStaticMarkup(createElement(Metronome, {
        songId: 'song-1',
        songBpm: 92,
        bpm: 120,
        setBpm: () => undefined,
        open: false,
        onClose: () => undefined,
        presentation,
      }));
      expect(markup).toBe('');
    }
  });

  it('renders a modal dialog with backdrop, close button, and metronome controls on mobile', () => {
    const markup = renderToStaticMarkup(createElement(Metronome, {
      songId: 'song-1',
      songBpm: 92,
      bpm: 120,
      setBpm: () => undefined,
      open: true,
      onClose: () => undefined,
      presentation: 'modal',
    }));
    expect(markup).toContain('class="modal-backdrop"');
    expect(markup).toContain('id="song-metronome"');
    expect(markup).toContain('class="modal chord-sheet metronome-modal"');
    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-modal="true"');
    expect(markup).toContain('aria-label="Metronome"');
    expect(markup).toContain('aria-label="Close metronome"');
    expect(markup).toContain('<h2>120 BPM</h2>');
    expect(markup).toContain('aria-pressed="false">Start</button>');
    expect(markup).toContain('value="120"');
    expect(markup).toContain('>Tap tempo</button>');
    expect(markup).toContain('>Original 92 BPM</button>');
  });

  it('renders a non-modal complementary side panel without a backdrop on desktop', () => {
    const markup = renderToStaticMarkup(createElement(Metronome, {
      songId: 'song-1',
      songBpm: 92,
      bpm: 120,
      setBpm: () => undefined,
      open: true,
      onClose: () => undefined,
      presentation: 'panel',
    }));
    expect(markup).toContain('<aside id="song-metronome" class="metronome-panel" role="complementary" aria-label="Metronome">');
    expect(markup).not.toContain('modal-backdrop');
    expect(markup).not.toContain('aria-modal');
    expect(markup).toContain('aria-label="Close metronome"');
    expect(markup).toContain('<h2>120 BPM</h2>');
    expect(markup).toContain('aria-pressed="false">Start</button>');
    expect(markup).toContain('value="120"');
    expect(markup).toContain('>Tap tempo</button>');
    expect(markup).toContain('>Original 92 BPM</button>');
  });

  it('renders an inline section without a nested complementary landmark inside the wide-desktop rail', () => {
    const markup = renderToStaticMarkup(createElement(Metronome, {
      songId: 'song-1',
      songBpm: 92,
      bpm: 120,
      setBpm: () => undefined,
      open: true,
      onClose: () => undefined,
      presentation: 'rail',
    }));
    expect(markup).toContain('<section id="song-metronome" class="metronome-panel metronome-rail-section" aria-label="Metronome">');
    expect(markup).not.toContain('modal-backdrop');
    expect(markup).not.toContain('aria-modal');
    expect(markup).not.toContain('role="complementary"');
    expect(markup).toContain('aria-label="Close metronome"');
    expect(markup).toContain('<h2>120 BPM</h2>');
    expect(markup).toContain('aria-pressed="false">Start</button>');
    expect(markup).toContain('value="120"');
    expect(markup).toContain('>Tap tempo</button>');
    expect(markup).toContain('>Original 92 BPM</button>');
  });

  it('closes the desktop side panel on Escape only when no modal or menu overlay is open', () => {
    expect(shouldCloseMetronomePanelOnEscape({ key: 'Escape' }, false)).toBe(true);
    expect(shouldCloseMetronomePanelOnEscape({ key: 'Enter' }, false)).toBe(false);
    expect(shouldCloseMetronomePanelOnEscape({ key: 'Escape', defaultPrevented: true }, false)).toBe(false);
    expect(shouldCloseMetronomePanelOnEscape({ key: 'Escape' }, true)).toBe(false);
  });

  it('stops playback whenever the metronome closes', () => {
    expect(isMetronomeActive(true, true)).toBe(true);
    expect(isMetronomeActive(false, true)).toBe(false);
    expect(isMetronomeActive(true, false)).toBe(false);
    expect(isMetronomeActive(false, false)).toBe(false);
  });

  it('accepts optional playback coordination props without changing rendered controls', () => {
    const markup = renderToStaticMarkup(createElement(Metronome, {
      songId: 'song-1',
      songBpm: 92,
      bpm: 120,
      setBpm: () => undefined,
      open: true,
      onClose: () => undefined,
      presentation: 'rail',
      stopSignal: 1,
      onPlayStart: () => undefined,
    }));
    expect(markup).toContain('<h2>120 BPM</h2>');
    expect(markup).toContain('aria-pressed="false">Start</button>');
  });
});
