import { useEffect, useRef, useState } from 'react';
import { TunerProcessor, type TunerState } from './tuner';

export function TunerScreen() {
  const [note, setNote] = useState('—');
  const [cents, setCents] = useState<number | null>(null);
  const [state, setState] = useState<TunerState>('silence');
  const [message, setMessage] = useState('Tap start to use your microphone.');
  const [active, setActive] = useState(false);
  const resource = useRef<{ stream: MediaStream; context: AudioContext; frame: number } | null>(null);

  const stop = () => {
    const current = resource.current;
    if (!current) return;
    cancelAnimationFrame(current.frame);
    current.stream.getTracks().forEach(track => track.stop());
    void current.context.close();
    resource.current = null;
    setActive(false);
    setState('silence');
    setMessage('Microphone stopped.');
  };
  useEffect(() => stop, []);

  const start = async () => {
    stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const context = new AudioContext();
      await context.resume();
      const highPass = context.createBiquadFilter();
      highPass.type = 'highpass'; highPass.frequency.value = 40;
      const lowPass = context.createBiquadFilter();
      lowPass.type = 'lowpass'; lowPass.frequency.value = 3500;
      const analyser = context.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0;
      context.createMediaStreamSource(stream).connect(highPass).connect(lowPass).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const processor = new TunerProcessor(context.sampleRate);
      let lastAnalysis = 0;
      const tick = (now: number) => {
        if (now - lastAnalysis >= 33) {
          lastAnalysis = now;
          analyser.getFloatTimeDomainData(samples);
          const result = processor.process(samples, now);
          setState(result.state);
          if (result.note && result.octave !== null && result.cents !== null) {
            setNote(`${result.note}${result.octave}`);
            setCents(Math.round(result.cents));
          } else if (result.state !== 'unstable') {
            setNote('—');
            setCents(null);
          }
        }
        if (resource.current) resource.current.frame = requestAnimationFrame(tick);
      };
      resource.current = { stream, context, frame: requestAnimationFrame(tick) };
      setActive(true);
      setMessage('Listening — play one string.');
    } catch {
      setMessage('Microphone permission is needed for the tuner.');
    }
  };

  const guidance = state === 'in-tune' ? 'In tune' : cents === null ? message : cents < -5 ? 'Tune up' : cents > 5 ? 'Tune down' : 'Hold steady';
  return <div className="tuner"><p>CHROMATIC TUNER</p><h1>Stay in tune.</h1><div className={`tuner-dial ${state}`} aria-live="polite"><span>{note}</span></div><p>{cents === null ? guidance : `${cents > 0 ? '+' : ''}${cents} cents · ${guidance}`}</p><button className="primary" onClick={active ? stop : start}>{active ? 'Stop tuner' : 'Start tuner'}</button></div>;
}
