import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { TuningForkIcon } from './TuningForkIcon';
import { TunerScreen, pointOnDial } from './TunerScreen';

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
    expect(tunerScreen).toContain('new TunerProcessor(context.sampleRate, 440)');
    expect(tunerScreen).toContain('{microphoneError &&');
    expect(tunerScreen).not.toContain('tuner-reference');
    expect(tunerScreen).not.toContain('Stop tuner');
  });

  it('always uses the balanced detector and has no pitch-detection setting', () => {
    expect(tunerScreen).toContain('new TunerProcessor(context.sampleRate, 440)');
    expect(tunerScreen).toContain('highPass.frequency.value = 40');
    expect(tunerScreen).toContain('lowPass.frequency.value = 3500');
    expect(tunerScreen).toContain('analyser.fftSize = 4096');
    expect(tunerScreen).toContain('now - lastAnalysis >= 33');
    expect(tunerScreen).not.toContain('loadTunerAlgorithm');
    expect(tunerScreen).not.toContain('PitchDetector');
    expect(tunerScreen).not.toContain('Pitch detection');
    expect(tunerScreen).not.toContain('role="radiogroup"');
    const app = readFileSync(new URL('./main.tsx', import.meta.url), 'utf8');
    expect(app).not.toContain('PitchDetectionSetting');
    expect(app).not.toContain('Pitch detection');
    const tuner = renderToStaticMarkup(<TunerScreen />);
    expect(tuner).not.toContain('Pitch detection');
    expect(tuner).not.toContain('>Balanced<');
    expect(tuner).not.toContain('>Smooth<');
    expect(tuner).not.toContain('>Steady<');
    expect(tuner).not.toContain('type="radio"');
  });
});
