import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { CloseButton } from './SharedUI';
import { DialogBackdrop } from './DialogBackdrop';
import { MAX_BPM, MIN_BPM, normalizeBpm, songBpm as usableSongBpm, tapTempo } from './tempo';

/** Viewport query matching the desktop sidebar breakpoint where the metronome docks as a side panel. */
export const DESKTOP_METRONOME_QUERY = '(min-width: 768px)';

/** Viewport query matching the wide-desktop song page breakpoint where the metronome integrates into the right rail. */
export const WIDE_DESKTOP_RAIL_QUERY = '(min-width: 1024px)';

export type MetronomePresentation = 'panel' | 'rail' | 'modal';

/** Selects the wide-desktop rail section, desktop side panel, or mobile modal presentation. */
export function metronomePresentationForMatches(
  matchesDesktop: boolean,
  matchesWideRail = false,
): MetronomePresentation {
  if (matchesWideRail) return 'rail';
  return matchesDesktop ? 'panel' : 'modal';
}

/** Tracks whether the metronome should render in the wide-desktop rail, as a desktop side panel, or as a mobile modal. */
export function useMetronomePresentation(override?: MetronomePresentation): MetronomePresentation {
  const [matches, setMatches] = useState(() => ({
    desktop: typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_METRONOME_QUERY).matches,
    wideRail: typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(WIDE_DESKTOP_RAIL_QUERY).matches,
  }));

  useEffect(() => {
    if (override || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const desktopQuery = window.matchMedia(DESKTOP_METRONOME_QUERY);
    const railQuery = window.matchMedia(WIDE_DESKTOP_RAIL_QUERY);
    const update = () => setMatches({ desktop: desktopQuery.matches, wideRail: railQuery.matches });
    update();
    desktopQuery.addEventListener('change', update);
    railQuery.addEventListener('change', update);
    return () => {
      desktopQuery.removeEventListener('change', update);
      railQuery.removeEventListener('change', update);
    };
  }, [override]);

  return override ?? metronomePresentationForMatches(matches.desktop, matches.wideRail);
}

/** Closes the non-modal desktop panel on Escape unless a modal or menu overlay takes precedence. */
export function shouldCloseMetronomePanelOnEscape(
  event: { key: string; defaultPrevented?: boolean },
  hasOpenOverlay = false,
): boolean {
  return event.key === 'Escape' && !event.defaultPrevented && !hasOpenOverlay;
}

/** Metronome clicks only run while the metronome is open and playback is active. */
export function isMetronomeActive(open: boolean, playing: boolean): boolean {
  return open && playing;
}

/**
 * Song-page metronome whose tempo can come from song data, manual entry, or taps.
 * Renders inside the permanent right rail on wide desktop (>=1024px), as a non-modal
 * right-hand side panel on narrow desktop (768-1023px), and as a modal bottom sheet on mobile.
 */
export function Metronome({
  songId,
  songBpm,
  bpm,
  setBpm,
  open,
  onClose,
  presentation,
  stopSignal = 0,
  onPlayStart,
}: {
  songId: string;
  songBpm?: number;
  bpm: number;
  setBpm: Dispatch<SetStateAction<number>>;
  open: boolean;
  onClose: () => void;
  presentation?: MetronomePresentation;
  /** Incremented by the parent when competing audio (such as a strumming pattern) starts playing. */
  stopSignal?: number;
  /** Notifies the parent when metronome playback starts so competing audio can stop. */
  onPlayStart?: () => void;
}) {
  const activePresentation = useMetronomePresentation(presentation);
  const originalBpm = usableSongBpm(songBpm);
  const [playing, setPlaying] = useState(false);
  const taps = useRef<number[]>([]);
  const audioContext = useRef<AudioContext>();
  const openRef = useRef(open);
  openRef.current = open;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onPlayStartRef = useRef(onPlayStart);
  onPlayStartRef.current = onPlayStart;
  const stopSignalRef = useRef(stopSignal);
  stopSignalRef.current = stopSignal;
  const active = isMetronomeActive(open, playing);

  useEffect(() => {
    setPlaying(false);
    setBpm(originalBpm ?? normalizeBpm(undefined));
    taps.current = [];
  }, [originalBpm, songId, setBpm]);

  useEffect(() => {
    if (stopSignal > 0) setPlaying(false);
  }, [stopSignal]);

  useEffect(() => {
    if (!open) {
      setPlaying(false);
      taps.current = [];
      if (audioContext.current?.state === 'running' && typeof audioContext.current.suspend === 'function') {
        void audioContext.current.suspend();
      }
    }
  }, [open]);

  useEffect(() => {
    if (!open || activePresentation === 'modal') return;
    const onKeyDown = (event: KeyboardEvent) => {
      const hasOpenOverlay = Boolean(document.querySelector('[aria-modal="true"], .song-actions-panel'));
      if (!shouldCloseMetronomePanelOnEscape(event, hasOpenOverlay)) return;
      event.preventDefault();
      setPlaying(false);
      taps.current = [];
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, activePresentation]);

  useEffect(() => () => { if (audioContext.current) void audioContext.current.close(); }, []);

  useEffect(() => {
    if (!active) return;
    const context = audioContext.current;
    if (!context) return;
    const click = () => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 1_100;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.25, context.currentTime + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.045);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.05);
    };
    click();
    const interval = window.setInterval(click, 60_000 / bpm);
    return () => window.clearInterval(interval);
  }, [active, bpm]);

  const changeBpm = (value: number) => { setBpm(normalizeBpm(value, bpm)); taps.current = []; };
  const tap = () => {
    const result = tapTempo(taps.current, performance.now());
    taps.current = result.taps;
    if (result.bpm) setBpm(result.bpm);
  };
  const toggle = async () => {
    if (!open) return;
    if (playing) { setPlaying(false); return; }
    const startStopSignal = stopSignalRef.current;
    onPlayStartRef.current?.();
    audioContext.current ??= new AudioContext();
    await audioContext.current.resume();
    if (!openRef.current || stopSignalRef.current !== startStopSignal) return;
    setPlaying(true);
  };
  const close = () => {
    setPlaying(false);
    taps.current = [];
    onClose();
  };

  if (!open) return null;

  const content = (
    <>
      <CloseButton onClick={close} label="Close metronome" />
      <p>METRONOME</p>
      <h2>{bpm} BPM</h2>
      <div className="metronome-controls">
        <button type="button" className={`metronome-toggle${playing ? ' playing' : ''}`} onClick={() => void toggle()} aria-pressed={playing}>{playing ? 'Stop' : 'Start'}</button>
        <label><span>BPM</span><input type="number" min={MIN_BPM} max={MAX_BPM} inputMode="numeric" value={bpm} onChange={event => changeBpm(event.currentTarget.valueAsNumber)} /></label>
        <button type="button" className="tap-tempo" onClick={tap}>Tap tempo</button>
        {originalBpm && <button type="button" className="original-tempo" onClick={() => changeBpm(originalBpm)} disabled={bpm === originalBpm}>Original {originalBpm} BPM</button>}
      </div>
    </>
  );

  if (activePresentation === 'rail') {
    return (
      <section
        id="song-metronome"
        className="metronome-panel metronome-rail-section"
        aria-label="Metronome"
      >
        {content}
      </section>
    );
  }

  if (activePresentation === 'panel') {
    return (
      <aside
        id="song-metronome"
        className="metronome-panel"
        role="complementary"
        aria-label="Metronome"
      >
        {content}
      </aside>
    );
  }

  return (
    <DialogBackdrop close={close}>
      <div
        id="song-metronome"
        className="modal chord-sheet metronome-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Metronome"
        onClick={event => event.stopPropagation()}
      >
        {content}
      </div>
    </DialogBackdrop>
  );
}
