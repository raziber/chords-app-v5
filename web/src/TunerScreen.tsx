import { useCallback, useEffect, useRef, useState } from 'react';
import { TunerProcessor, type TunerReading, type TunerState } from './tuner';
import { TuningForkIcon } from './TuningForkIcon';
import './tuner.css';

type HistoryPoint = { time: number; cents: number | null };
const EMPTY: TunerReading = { frequencyHz: null, note: null, octave: null, cents: null, confidence: 0, state: 'silence' };
const REFERENCE_STORAGE_KEY = 'chords.tuner.reference-frequency';
const DEFAULT_REFERENCE_FREQUENCY = 440;
function loadReferenceFrequency() {
  try {
    const parsed = Number(typeof localStorage === 'undefined' ? null : localStorage.getItem(REFERENCE_STORAGE_KEY));
    return Number.isFinite(parsed) && parsed >= 400 && parsed <= 480 ? parsed : DEFAULT_REFERENCE_FREQUENCY;
  } catch { return DEFAULT_REFERENCE_FREQUENCY; }
}

function pointOnDial(cents: number, radius: number) {
  const angle = (-125 + ((Math.max(-50, Math.min(50, cents)) + 50) / 100) * 250 - 90) * Math.PI / 180;
  return { x: 150 + radius * Math.cos(angle), y: 150 + radius * Math.sin(angle) };
}

function TunerDial({ reading }: { reading: TunerReading }) {
  const visible = reading.note !== null && reading.cents !== null;
  const cents = reading.cents ?? 0;
  const tip = pointOnDial(cents, 112);
  const ticks = Array.from({ length: 11 }, (_, index) => -50 + index * 10);
  return <div className={`meter-card ${reading.state}`}>
    <svg className="tuner-meter" viewBox="0 0 300 300" role="img" aria-label={visible ? `${reading.note}${reading.octave}, ${Math.round(cents)} cents` : 'Waiting for a note'}>
      <path className="meter-arc" d="M 34 219 A 125 125 0 1 1 266 219" />
      <path className="meter-good" d="M 137 27 A 125 125 0 0 1 163 27" />
      {ticks.map(value => { const outer = pointOnDial(value, 125), inner = pointOnDial(value, value % 50 === 0 ? 106 : 112), label = pointOnDial(value, 92); return <g key={value}>
        <line className={value % 50 === 0 ? 'meter-tick major' : 'meter-tick'} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} />
        {(value % 50 === 0) && <text className="meter-label" x={label.x} y={label.y}>{value > 0 ? `+${value}` : value}</text>}
      </g>; })}
      {visible && <line className="meter-needle" x1="150" y1="150" x2={tip.x} y2={tip.y} />}
      <circle className="needle-pin" cx="150" cy="150" r="5" />
      <text className="meter-note" x="150" y="153">{reading.note ?? '—'}</text>
      <text className="meter-cents" x="150" y="185">{visible ? `${cents > 0 ? '+' : ''}${cents.toFixed(1)} cents` : 'Play a note'}</text>
    </svg>
  </div>;
}

function ToneHistory({ points }: { points: HistoryPoint[] }) {
  const now = points.at(-1)?.time ?? 0;
  const plot = points.filter(point => point.time >= now - 3000);
  const segments: string[] = []; let current = '';
  for (const point of plot) {
    if (point.cents === null) { if (current) segments.push(current); current = ''; continue; }
    const x = 12 + Math.max(0, 276 - ((now - point.time) / 3000) * 276);
    const y = 48 - (Math.max(-50, Math.min(50, point.cents)) / 50) * 34;
    current += `${current ? ' L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  if (current) segments.push(current);
  return <div className="tone-history"><div className="history-heading"><span>Pitch stability</span><small>last 3 seconds</small></div><svg viewBox="0 0 300 96" preserveAspectRatio="none" aria-label="Recent pitch accuracy">
    <line x1="12" y1="14" x2="288" y2="14" /><line className="history-center" x1="12" y1="48" x2="288" y2="48" /><line x1="12" y1="82" x2="288" y2="82" />
    <text x="286" y="43">0</text>{segments.map((path, index) => <path key={index} d={path} />)}
  </svg></div>;
}

export function TunerScreen() {
  const [reading, setReading] = useState<TunerReading>(EMPTY);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [message, setMessage] = useState('Starting microphone…');
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(true);
  const [referenceFrequency, setReferenceFrequency] = useState(loadReferenceFrequency);
  const resource = useRef<{ stream: MediaStream; context: AudioContext; frame: number } | null>(null);
  const processorRef = useRef<TunerProcessor | null>(null);
  const lifecycle = useRef(0);
  const stop = useCallback((updateUi = true) => {
    lifecycle.current += 1;
    const current = resource.current;
    if (current) { cancelAnimationFrame(current.frame); current.stream.getTracks().forEach(track => track.stop()); void current.context.close(); resource.current = null; }
    if (updateUi) { setActive(false); setStarting(false); setReading(EMPTY); setHistory([]); setMessage('Microphone stopped.'); }
  }, []);

  const start = useCallback(async () => {
    stop(false);
    const request = lifecycle.current;
    setStarting(true); setMessage('Starting microphone…');
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (request !== lifecycle.current) { stream.getTracks().forEach(track => track.stop()); return; }
      context = new AudioContext(); await context.resume();
      if (request !== lifecycle.current) { stream.getTracks().forEach(track => track.stop()); void context.close(); return; }
      const highPass = context.createBiquadFilter(); highPass.type = 'highpass'; highPass.frequency.value = 40;
      const lowPass = context.createBiquadFilter(); lowPass.type = 'lowpass'; lowPass.frequency.value = 3500;
      const analyser = context.createAnalyser(); analyser.fftSize = 4096; analyser.smoothingTimeConstant = 0;
      context.createMediaStreamSource(stream).connect(highPass).connect(lowPass).connect(analyser);
      const samples = new Float32Array(analyser.fftSize), processor = new TunerProcessor(context.sampleRate, referenceFrequency); processorRef.current = processor; let lastAnalysis = 0;
      const tick = (now: number) => { if (now - lastAnalysis >= 33) { lastAnalysis = now; analyser.getFloatTimeDomainData(samples); const next = processor.process(samples, now); setReading(next); setHistory(old => [...old, { time: now, cents: next.note ? next.cents : null }].filter(point => point.time >= now - 3000).slice(-120)); } if (resource.current) resource.current.frame = requestAnimationFrame(tick); };
      resource.current = { stream, context, frame: requestAnimationFrame(tick) }; setActive(true); setStarting(false); setMessage('Listening');
    } catch {
      if (!resource.current) { stream?.getTracks().forEach(track => track.stop()); if (context) void context.close(); }
      if (request === lifecycle.current) { setStarting(false); setMessage('Microphone permission is needed. Check your browser settings and try again.'); }
    }
  }, [stop]);
  useEffect(() => { void start(); return () => stop(false); }, [start, stop]);

  const changeReferenceFrequency = (value: number) => {
    if (!Number.isFinite(value) || value < 400 || value > 480) return;
    setReferenceFrequency(value);
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(REFERENCE_STORAGE_KEY, String(value)); } catch { /* Storage may be disabled by the browser. */ }
    if (processorRef.current) processorRef.current.referenceFrequency = value;
  };

  const status: Record<TunerState, string> = { silence: active ? 'Play one string' : message, acquiring: 'Finding the note…', locked: reading.cents! < -5 ? 'Tune up' : reading.cents! > 5 ? 'Tune down' : 'Hold steady', 'in-tune': 'In tune', unstable: 'Signal fading…' };
  return <div className="tuner tuner-page"><div className="tuner-heading"><div><p>CHROMATIC TUNER</p><h1>Stay in tune.</h1></div><span className={`listening-indicator ${active ? 'active' : ''}`}><i />{active ? 'Mic on' : 'Mic off'}</span></div>
    <div className="tuner-layout"><section><TunerDial reading={reading} /><div className={`tuner-status ${reading.state}`} aria-live="polite"><strong>{status[reading.state]}</strong><span>{reading.frequencyHz && reading.note ? `${reading.note}${reading.octave}  ·  ${reading.frequencyHz.toFixed(1)} Hz` : active ? 'Pluck a single string and let it ring.' : 'Your audio stays on this device.'}</span></div></section><ToneHistory points={history} /></div>
    <label className="tuner-reference" htmlFor="tuner-reference-frequency"><span>A4 reference</span><span><input id="tuner-reference-frequency" type="number" min="400" max="480" step="1" inputMode="decimal" value={referenceFrequency} onChange={event => changeReferenceFrequency(event.currentTarget.valueAsNumber)} /> Hz</span><small>Standard tuning uses 440 Hz.</small></label>
    <button className={`tuner-action ${active ? 'stop' : ''}`} onClick={active ? () => stop() : start} disabled={starting}><span>{active ? '■' : <TuningForkIcon />}</span>{active ? 'Stop tuner' : starting ? 'Starting tuner…' : 'Try microphone again'}</button>
  </div>;
}
