import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { TuningForkIcon } from './TuningForkIcon';

const tunerScreen = readFileSync(new URL('./TunerScreen.tsx', import.meta.url), 'utf8');

describe('tuner entry experience', () => {
  it('starts microphone capture when the tuner screen mounts and cleans it up when leaving', () => {
    expect(tunerScreen).toMatch(/useEffect\(\(\) => \{ void start\(\); return \(\) => stop\(false\); \}, \[start, stop\]\)/);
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
    expect(tunerScreen).toContain('new TunerProcessor(context.sampleRate)');
    expect(tunerScreen).toContain('{microphoneError &&');
    expect(tunerScreen).not.toContain('tuner-reference');
    expect(tunerScreen).not.toContain('Stop tuner');
  });
});
