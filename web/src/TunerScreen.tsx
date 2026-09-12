import { useEffect, useRef, useState } from 'react';
import { autoCorrelate, noteFromFrequency } from './music';

export function TunerScreen() {
  const [note, setNote] = useState('—'), [cents, setCents] = useState<number | null>(null), [message, setMessage] = useState('Tap start to use your microphone.'), [active, setActive] = useState(false);
  const resource = useRef<{ stream: MediaStream; context: AudioContext; frame: number } | null>(null);
  const stop = () => { const x = resource.current; if (!x) return; cancelAnimationFrame(x.frame); x.stream.getTracks().forEach(t => t.stop()); x.context.close(); resource.current = null; setActive(false); setMessage('Microphone stopped.'); };
  useEffect(() => stop, []);
  const start = async () => { stop(); try { const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation:false, noiseSuppression:false } }); const context = new AudioContext(), analyser = context.createAnalyser(); analyser.fftSize = 4096; context.createMediaStreamSource(stream).connect(analyser); const samples = new Float32Array(analyser.fftSize); const tick = () => { analyser.getFloatTimeDomainData(samples); const result = noteFromFrequency(autoCorrelate(samples, context.sampleRate) ?? NaN); if (result) { setNote(result.name); setCents(result.cents); } if(resource.current) resource.current.frame=requestAnimationFrame(tick); }; resource.current = { stream, context, frame: requestAnimationFrame(tick) }; setActive(true); setMessage('Listening — play one string.'); } catch { setMessage('Microphone permission is needed for the tuner.'); } };
  return <div className="tuner"><p>CHROMATIC TUNER</p><h1>Stay in tune.</h1><div className="tuner-dial"><span>{note}</span></div><p>{cents === null ? message : `${cents > 0 ? '+' : ''}${cents} cents · ${message}`}</p><button className="primary" onClick={active ? stop : start}>{active ? 'Stop tuner' : 'Start tuner'}</button></div>;
}
