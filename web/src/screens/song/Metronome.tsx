import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { MAX_BPM, MIN_BPM, normalizeBpm, songBpm as usableSongBpm, tapTempo } from '../../lib/tempo';

/** Compact song-page metronome whose tempo can come from song data, manual entry, or taps. */
export function Metronome({ songId, songBpm, bpm, setBpm, open }: { songId: string; songBpm?: number; bpm: number; setBpm: Dispatch<SetStateAction<number>>; open: boolean }) {
  const originalBpm = usableSongBpm(songBpm);
  const [playing, setPlaying] = useState(false);
  const taps = useRef<number[]>([]);
  const audioContext = useRef<AudioContext>();

  useEffect(() => {
    setPlaying(false);
    setBpm(originalBpm ?? normalizeBpm(undefined));
    taps.current = [];
  }, [originalBpm, songId, setBpm]);

  useEffect(() => () => { if (audioContext.current) void audioContext.current.close(); }, []);

  useEffect(() => {
    if (!playing) return;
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
  }, [bpm, playing]);

  const changeBpm = (value: number) => { setBpm(normalizeBpm(value, bpm)); taps.current = []; };
  const tap = () => {
    const result = tapTempo(taps.current, performance.now());
    taps.current = result.taps;
    if (result.bpm) setBpm(result.bpm);
  };
  const toggle = async () => {
    if (playing) { setPlaying(false); return; }
    audioContext.current ??= new AudioContext();
    await audioContext.current.resume();
    setPlaying(true);
  };

  return <div className="metronome" id="song-metronome" hidden={!open}>
    <div className="metronome-controls">
      <button type="button" className={`metronome-toggle${playing ? ' playing' : ''}`} onClick={() => void toggle()} aria-pressed={playing}>{playing ? 'Stop' : 'Start'}</button>
      <label><span>BPM</span><input type="number" min={MIN_BPM} max={MAX_BPM} inputMode="numeric" value={bpm} onChange={event => changeBpm(event.currentTarget.valueAsNumber)} /></label>
      <button type="button" className="tap-tempo" onClick={tap}>Tap tempo</button>
      {originalBpm && <button type="button" className="original-tempo" onClick={() => changeBpm(originalBpm)} disabled={bpm === originalBpm}>Original {originalBpm} BPM</button>}
    </div>
  </div>;
}
