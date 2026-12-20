import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { CloseButton } from './SharedUI';
import { DialogBackdrop } from './DialogBackdrop';
import { MAX_BPM, MIN_BPM, normalizeBpm, songBpm as usableSongBpm, tapTempo } from './tempo';

/** Metronome clicks only run while the modal is open and playback is active. */
export function isMetronomeActive(open: boolean, playing: boolean): boolean {
  return open && playing;
}

/** Modal song-page metronome whose tempo can come from song data, manual entry, or taps. */
export function Metronome({
  songId,
  songBpm,
  bpm,
  setBpm,
  open,
  onClose,
}: {
  songId: string;
  songBpm?: number;
  bpm: number;
  setBpm: Dispatch<SetStateAction<number>>;
  open: boolean;
  onClose: () => void;
}) {
  const originalBpm = usableSongBpm(songBpm);
  const [playing, setPlaying] = useState(false);
  const taps = useRef<number[]>([]);
  const audioContext = useRef<AudioContext>();
  const openRef = useRef(open);
  openRef.current = open;
  const active = isMetronomeActive(open, playing);

  useEffect(() => {
    setPlaying(false);
    setBpm(originalBpm ?? normalizeBpm(undefined));
    taps.current = [];
  }, [originalBpm, songId, setBpm]);

  useEffect(() => {
    if (!open) {
      setPlaying(false);
      taps.current = [];
      if (audioContext.current?.state === 'running' && typeof audioContext.current.suspend === 'function') {
        void audioContext.current.suspend();
      }
    }
  }, [open]);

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
    audioContext.current ??= new AudioContext();
    await audioContext.current.resume();
    if (!openRef.current) return;
    setPlaying(true);
  };
  const close = () => {
    setPlaying(false);
    taps.current = [];
    onClose();
  };

  if (!open) return null;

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
        <CloseButton onClick={close} label="Close metronome" />
        <p>METRONOME</p>
        <h2>{bpm} BPM</h2>
        <div className="metronome-controls">
          <button type="button" className={`metronome-toggle${playing ? ' playing' : ''}`} onClick={() => void toggle()} aria-pressed={playing}>{playing ? 'Stop' : 'Start'}</button>
          <label><span>BPM</span><input type="number" min={MIN_BPM} max={MAX_BPM} inputMode="numeric" value={bpm} onChange={event => changeBpm(event.currentTarget.valueAsNumber)} /></label>
          <button type="button" className="tap-tempo" onClick={tap}>Tap tempo</button>
          {originalBpm && <button type="button" className="original-tempo" onClick={() => changeBpm(originalBpm)} disabled={bpm === originalBpm}>Original {originalBpm} BPM</button>}
        </div>
      </div>
    </DialogBackdrop>
  );
}
