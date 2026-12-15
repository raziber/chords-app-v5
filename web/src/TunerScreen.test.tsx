import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { PitchDetectionChoices, PitchDetectionSetting } from './PitchDetectionSetting';
import { FRAME_SAMPLES } from './pitchDetector';
import { TuningForkIcon } from './TuningForkIcon';
import { TunerScreen, pointOnDial } from './TunerScreen';
import { TUNER_ALGORITHM_STORAGE_KEY, type TunerAlgorithmId } from './tunerAlgorithm';

const tunerScreen = readFileSync(new URL('./TunerScreen.tsx', import.meta.url), 'utf8');

describe('tuner entry experience', () => {
  it('starts microphone capture when the tuner screen mounts and cleans it up when leaving', () => {
    expect(tunerScreen).toMatch(/useEffect\(\(\) => \{ void start\(\); return \(\) => stop\(false\); \}, \[start, stop\]\)/);
  });

  it('aligns the arc, ticks and marker on the same dial geometry', () => {
    for (const cents of [-50, 0, 50]) {
      const point = pointOnDial(cents, 125);
      expect(Math.hypot(point.x - 150, point.y - 150)).toBeCloseTo(125);
    }
    expect(pointOnDial(0, 125)).toEqual({ x: 150, y: 25 });
    expect(tunerScreen).toContain('pointOnDial(-50, 125)');
    expect(tunerScreen).toContain('pointOnDial(50, 125)');
    expect(tunerScreen).not.toContain('needle-pin');
  });

  it('renders the shared tuner symbol as a tuning fork', () => {
    const icon = renderToStaticMarkup(<TuningForkIcon />);
    expect(icon).toContain('<svg');
    expect(icon).toContain('rotate(-45 14 14)');
    expect(icon).toContain('M8 3v7.5a6 6 0 0 0 12 0V3');
    expect(icon).toContain('<circle cx="14" cy="25" r="2"></circle>');
    expect(icon).not.toContain('role="img"');
  });

  it('uses standard tuning and only offers retry when microphone access fails', () => {
    expect(tunerScreen).toContain('new TunerProcessor(context.sampleRate, 440,');
    expect(tunerScreen).toContain('{microphoneError &&');
    expect(tunerScreen).not.toContain('tuner-reference');
    expect(tunerScreen).not.toContain('Stop tuner');
  });

  it('uses the saved detector and does not offer a selector on the tuner screen', () => {
    expect(tunerScreen).toContain('loadTunerAlgorithm()');
    expect(tunerScreen).not.toContain('Pitch detection');
    expect(tunerScreen).not.toContain('role="radiogroup"');
    expect(tunerScreen).not.toContain('saveTunerAlgorithm');
    expect(tunerScreen).toContain("algorithm === 'steady'");
    expect(tunerScreen).toContain('new PitchDetector(context.sampleRate)');
    expect(tunerScreen).toContain("new TunerProcessor(context.sampleRate, 440, algorithm === 'balanced')");
    expect(tunerScreen).toContain('highPass.frequency.value = 40');
    expect(tunerScreen).toContain('lowPass.frequency.value = 3500');
    expect(tunerScreen).toContain('analyser.fftSize = 4096');
    expect(tunerScreen).toContain('now - lastAnalysis >= 33');
    const worklet = readFileSync(new URL('./tunerCapture.worklet.js', import.meta.url), 'utf8');
    expect(worklet).toContain(`const frameSize = ${FRAME_SAMPLES}`);
    expect(worklet).toContain("registerProcessor('chords-tuner-capture'");
    expect(tunerScreen).toContain("'chords-tuner-capture'");
    const app = readFileSync(new URL('./main.tsx', import.meta.url), 'utf8');
    expect(app).toContain('<PitchDetectionSetting/>');

    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    try {
      const tuner = renderToStaticMarkup(<TunerScreen />);
      expect(tuner).not.toContain('Pitch detection');
      expect(tuner).not.toContain('>Balanced<');
      expect(tuner).not.toContain('>Smooth<');
      expect(tuner).not.toContain('>Steady<');
      expect(tuner).not.toContain('type="radio"');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('offers balanced, smooth, and steady in settings and defaults to balanced', () => {
    const chosen: TunerAlgorithmId[] = [];
    const radios = (value: TunerAlgorithmId) => radioInputs(PitchDetectionChoices({ value, onChange: next => chosen.push(next) }));
    expect(radios('balanced').map(input => input.props.value)).toEqual(['balanced', 'smooth', 'steady']);
    expect(radios('balanced').find(input => input.props.value === 'balanced')?.props.checked).toBe(true);
    radios('balanced').find(input => input.props.value === 'smooth')?.props.onChange?.();
    radios('smooth').find(input => input.props.value === 'steady')?.props.onChange?.();
    radios('steady').find(input => input.props.value === 'balanced')?.props.onChange?.();
    expect(chosen).toEqual(['smooth', 'steady', 'balanced']);
    const settingSource = readFileSync(new URL('./PitchDetectionSetting.tsx', import.meta.url), 'utf8');
    expect(settingSource).toContain('saveTunerAlgorithm(next)');

    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => { stored.set(key, value); },
    });
    const checkedValue = (markup: string) => markup.match(/<input type="radio"[^>]*checked=""[^>]*>/)?.[0] ?? '';
    try {
      const fresh = renderToStaticMarkup(<PitchDetectionSetting />);
      expect(fresh).toContain('Pitch detection');
      expect(fresh).toContain('>Balanced<');
      expect(fresh).toContain('>Smooth<');
      expect(fresh).toContain('>Steady<');
      expect(fresh).not.toContain('>Standard<');
      expect(fresh).not.toContain('>Autocorrelation<');
      expect(fresh).not.toContain('>Combined<');
      expect(checkedValue(fresh)).toContain('value="balanced"');

      stored.set(TUNER_ALGORITHM_STORAGE_KEY, 'standard');
      expect(checkedValue(renderToStaticMarkup(<PitchDetectionSetting />))).toContain('value="smooth"');
      stored.set(TUNER_ALGORITHM_STORAGE_KEY, 'correlation');
      expect(checkedValue(renderToStaticMarkup(<PitchDetectionSetting />))).toContain('value="steady"');
      stored.set(TUNER_ALGORITHM_STORAGE_KEY, 'combined');
      expect(checkedValue(renderToStaticMarkup(<PitchDetectionSetting />))).toContain('value="balanced"');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

function radioInputs(node: ReactNode): ReactElement<{ value?: string; checked?: boolean; onChange?: () => void }>[] {
  if (!isValidElement(node)) return [];
  const props = node.props as { value?: string; checked?: boolean; onChange?: () => void; children?: ReactNode };
  const here = node.type === 'input' ? [node as ReactElement<{ value?: string; checked?: boolean; onChange?: () => void }>] : [];
  const children = props.children;
  const nested = Array.isArray(children) ? children.flatMap(child => radioInputs(child)) : radioInputs(children);
  return [...here, ...nested];
}
