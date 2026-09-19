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
    expect(icon).toContain('M7 3v5');
    expect(icon).not.toContain('role="img"');
  });

  it('keeps a microphone retry action available after automatic start fails', () => {
    expect(tunerScreen).toContain("'Try microphone again'");
    expect(tunerScreen).toContain('disabled={starting}');
  });
});
