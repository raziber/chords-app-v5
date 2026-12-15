import { useCallback, useEffect, useRef, useState } from 'react';
import { PitchDetector } from './pitchDetector';
import { TunerProcessor, type TunerReading } from './tuner';
import { loadTunerAlgorithm, readingFromPitchFrame, saveTunerAlgorithm, TUNER_ALGORITHMS, type TunerAlgorithmId } from './tunerAlgorithm';
import './tuner.css';

type HistoryPoint = { time: number; cents: number | null };
const EMPTY: TunerReading = { frequencyHz: null, note: null, octave: null, cents: null, confidence: 0, state: 'silence' };
export function TunerAlgorithmPicker({ value, onChange }: { value: TunerAlgorithmId; onChange: (value: TunerAlgorithmId) => void }) {
  return <div className="tuner-algorithm">
    <span id="tuner-algorithm-label">Pitch detection</span>
    <div role="radiogroup" aria-labelledby="tuner-algorithm-label">
      {TUNER_ALGORITHMS.map(option => <label key={option.id}>
        <input type="radio" name="tuner-algorithm" value={option.id} checked={value === option.id} onChange={() => onChange(option.id)} />
        {option.label}
      </label>)}
    </div>
  </div>;
}

export function pointOnDial(cents: number, radius: number) {
  const angle = (-125 + ((Math.max(-50, Math.min(50, cents)) + 50) / 100) * 250 - 90) * Math.PI / 180;
  return { x: 150 + radius * Math.cos(angle), y: 150 + radius * Math.sin(angle) };
}

function TunerDial({ reading }: { reading: TunerReading }) {
  const visible = reading.note !== null && reading.cents !== null;
  const cents = reading.cents ?? 0;
  const start = pointOnDial(-50, 125), end = pointOnDial(50, 125);
  const markerInner = pointOnDial(cents, 108), markerOuter = pointOnDial(cents, 130);
  const ticks = Array.from({ length: 11 }, (_, index) => -50 + index * 10);
  return <div className={`meter-card ${reading.state}`}>
    <svg className="tuner-meter" viewBox="0 0 300 300" role="img" aria-label={visible ? `${reading.note}${reading.octave}, ${Math.round(cents)} cents` : 'Waiting for a note'}>
      <path className="meter-arc" d={`M ${start.x} ${start.y} A 125 125 0 1 1 ${end.x} ${end.y}`} />
      {ticks.map(value => { const outer = pointOnDial(value, 125), inner = pointOnDial(value, value % 50 === 0 ? 106 : 112), label = pointOnDial(value, 92); return <g key={value}>
        <line className={value % 50 === 0 ? 'meter-tick major' : 'meter-tick'} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} />
        {(value % 50 === 0) && <text className="meter-label" x={label.x} y={label.y}>{value > 0 ? `+${value}` : value}</text>}
      </g>; })}
      {visible && <line className="meter-needle" x1={markerInner.x} y1={markerInner.y} x2={markerOuter.x} y2={markerOuter.y} />}
      <text className="meter-note" x="150" y="153">{reading.note ?? '–'}</text>
      <text className="meter-cents" x="150" y="185">{visible ? `${cents > 0 ? '+' : ''}${cents.toFixed(1)} cents` : ''}</text>
    </svg>
  </div>;
}

function ToneHistory({ points }: { points: HistoryPoint[] }) {
  const now = points.at(-1)?.time ?? 0;
  const plot = points.filter(point => point.time >= now - 3000);
  const segments: string[] = []; let current = '';
  for (const point of plot) {
    if (point.cents === null) { if (current) segments.push(current); current = ''; continue; }
    const x = Math.max(0, 300 - ((now - point.time) / 3000) * 300);
    const y = 60 - (Math.max(-50, Math.min(50, point.cents)) / 50) * 58;
    current += `${current ? ' L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  if (current) segments.push(current);
  return <div className="tone-history"><svg viewBox="0 0 300 120" preserveAspectRatio="none" aria-label="Recent pitch accuracy">
    <line x1="0" y1="2" x2="300" y2="2" /><line className="history-center" x1="0" y1="60" x2="300" y2="60" /><line x1="0" y1="118" x2="300" y2="118" />
    {segments.map((path, index) => <path key={index} d={path} />)}
  </svg></div>;
}

export function TunerScreen() {
  const [reading, setReading] = useState<TunerReading>(EMPTY);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [microphoneError, setMicrophoneError] = useState(false);
  const [algorithm, setAlgorithm] = useState<TunerAlgorithmId>(loadTunerAlgorithm);
  const resource = useRef<{ stream: MediaStream; context: AudioContext; frame: number; worklet?: AudioWorkletNode } | null>(null);
  const lifecycle = useRef(0);
  const stop = useCallback((updateUi = true) => {
    lifecycle.current += 1;
    const current = resource.current;
    if (current) {
      cancelAnimationFrame(current.frame);
      if (current.worklet) { current.worklet.port.onmessage = null; current.worklet.disconnect(); }
      current.stream.getTracks().forEach(track => track.stop());
      void current.context.close();
      resource.current = null;
    }
    if (updateUi) { setReading(EMPTY); setHistory([]); }
  }, []);

  const start = useCallback(async () => {
    stop(false);
    const request = lifecycle.current;
    setMicrophoneError(false);
    setReading(EMPTY);
    setHistory([]);
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: algorithm === 'correlation'
          ? { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
          : { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (request !== lifecycle.current) { stream.getTracks().forEach(track => track.stop()); return; }
      context = new AudioContext(); await context.resume();
      if (request !== lifecycle.current) { stream.getTracks().forEach(track => track.stop()); void context.close(); return; }
      if (algorithm === 'correlation') {
        await context.audioWorklet.addModule(new URL('./tunerCapture.worklet.js', import.meta.url));
        if (request !== lifecycle.current) { stream.getTracks().forEach(track => track.stop()); void context.close(); return; }
        const detector = new PitchDetector(context.sampleRate);
        const worklet = new AudioWorkletNode(context, 'chords-tuner-capture', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] });
        worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
          if (request !== lifecycle.current) return;
          const now = performance.now();
          const next = readingFromPitchFrame(detector.process(event.data));
          setReading(next);
          setHistory(old => [...old, { time: now, cents: next.note ? next.cents : null }].filter(point => point.time >= now - 3000).slice(-120));
        };
        const source = context.createMediaStreamSource(stream);
        source.connect(worklet);
        worklet.connect(context.destination);
        resource.current = { stream, context, frame: 0, worklet };
        return;
      }
      const highPass = context.createBiquadFilter(); highPass.type = 'highpass'; highPass.frequency.value = 40;
      const lowPass = context.createBiquadFilter(); lowPass.type = 'lowpass'; lowPass.frequency.value = 3500;
      const analyser = context.createAnalyser(); analyser.fftSize = 4096; analyser.smoothingTimeConstant = 0;
      context.createMediaStreamSource(stream).connect(highPass).connect(lowPass).connect(analyser);
      const samples = new Float32Array(analyser.fftSize), processor = new TunerProcessor(context.sampleRate, 440, algorithm === 'combined'); let lastAnalysis = 0;
      const tick = (now: number) => { if (now - lastAnalysis >= 33) { lastAnalysis = now; analyser.getFloatTimeDomainData(samples); const next = processor.process(samples, now); setReading(next); setHistory(old => [...old, { time: now, cents: next.note ? next.cents : null }].filter(point => point.time >= now - 3000).slice(-120)); } if (resource.current) resource.current.frame = requestAnimationFrame(tick); };
      resource.current = { stream, context, frame: requestAnimationFrame(tick) };
    } catch {
      if (!resource.current) { stream?.getTracks().forEach(track => track.stop()); if (context) void context.close(); }
      if (request === lifecycle.current) setMicrophoneError(true);
    }
  }, [algorithm, stop]);
  useEffect(() => { void start(); return () => stop(false); }, [start, stop]);

  return <div className="tuner-page">
    <h1>Tuner</h1>
    <TunerAlgorithmPicker value={algorithm} onChange={next => { saveTunerAlgorithm(next); setAlgorithm(next); }} />
    <div className="tuner-layout"><TunerDial reading={reading} /><ToneHistory points={history} /></div>
    {microphoneError && <div className="tuner-error" role="alert">Microphone access is needed. Check your browser settings. <button onClick={() => void start()}>Try again</button></div>}
  </div>;
}
