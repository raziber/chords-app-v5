import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { FRAME_SAMPLES } from './pitchDetector';
import { TuningForkIcon } from './TuningForkIcon';
import { TunerAlgorithmPicker, TunerScreen, pointOnDial } from './TunerScreen';
import type { TunerAlgorithmId } from './tunerAlgorithm';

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

  it('keeps standard and autocorrelation selectable and adds combined', () => {
    const chosen: TunerAlgorithmId[] = [];
    const onChange = (value: TunerAlgorithmId) => chosen.push(value);
    const radios = (value: TunerAlgorithmId) => radioInputs(TunerAlgorithmPicker({ value, onChange }));
    expect(radios('standard').map(input => input.props.value)).toEqual(['standard', 'correlation', 'combined']);
    expect(radios('standard').find(input => input.props.value === 'standard')?.props.checked).toBe(true);
    radios('standard').find(input => input.props.value === 'correlation')?.props.onChange?.();
    radios('correlation').find(input => input.props.value === 'combined')?.props.onChange?.();
    radios('combined').find(input => input.props.value === 'standard')?.props.onChange?.();
    expect(chosen).toEqual(['correlation', 'combined', 'standard']);

    expect(tunerScreen).toContain("algorithm === 'correlation'");
    expect(tunerScreen).toContain('new PitchDetector(context.sampleRate)');
    expect(tunerScreen).toContain("new TunerProcessor(context.sampleRate, 440, algorithm === 'combined')");
    expect(tunerScreen).toContain('highPass.frequency.value = 40');
    expect(tunerScreen).toContain('lowPass.frequency.value = 3500');
    expect(tunerScreen).toContain('analyser.fftSize = 4096');
    expect(tunerScreen).toContain('now - lastAnalysis >= 33');
    const worklet = readFileSync(new URL('./tunerCapture.worklet.js', import.meta.url), 'utf8');
    expect(worklet).toContain(`const frameSize = ${FRAME_SAMPLES}`);
    expect(worklet).toContain("registerProcessor('chords-tuner-capture'");
    expect(tunerScreen).toContain("'chords-tuner-capture'");
  });

  it('shows the stored detector and defaults to standard', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    const checkedInput = (markup: string) => markup.match(/<input type="radio"[^>]*checked=""[^>]*>/)?.[0] ?? '';
    try {
      const standard = renderToStaticMarkup(<TunerScreen />);
      expect(standard).toContain('Pitch detection');
      expect(standard).toContain('>Standard<');
      expect(standard).toContain('>Autocorrelation<');
      expect(standard).toContain('>Combined<');
      expect(checkedInput(standard)).toContain('value="standard"');

      vi.stubGlobal('localStorage', { getItem: () => 'correlation', setItem: () => undefined });
      const correlation = renderToStaticMarkup(<TunerScreen />);
      expect(checkedInput(correlation)).toContain('value="correlation"');

      vi.stubGlobal('localStorage', { getItem: () => 'combined', setItem: () => undefined });
      const combined = renderToStaticMarkup(<TunerScreen />);
      expect(checkedInput(combined)).toContain('value="combined"');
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
