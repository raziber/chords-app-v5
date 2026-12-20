import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isMetronomeActive, Metronome } from './Metronome';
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

describe('Metronome modal', () => {
  it('renders nothing while closed instead of an inline hidden block', () => {
    const markup = renderToStaticMarkup(createElement(Metronome, {
      songId: 'song-1',
      songBpm: 92,
      bpm: 120,
      setBpm: () => undefined,
      open: false,
      onClose: () => undefined,
    }));
    expect(markup).toBe('');
  });

  it('renders a modal dialog with backdrop, close button, and metronome controls when open', () => {
    const markup = renderToStaticMarkup(createElement(Metronome, {
      songId: 'song-1',
      songBpm: 92,
      bpm: 120,
      setBpm: () => undefined,
      open: true,
      onClose: () => undefined,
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

  it('stops playback whenever the modal closes', () => {
    expect(isMetronomeActive(true, true)).toBe(true);
    expect(isMetronomeActive(false, true)).toBe(false);
    expect(isMetronomeActive(true, false)).toBe(false);
    expect(isMetronomeActive(false, false)).toBe(false);
  });
});
