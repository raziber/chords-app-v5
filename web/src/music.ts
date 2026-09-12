const SHARPS = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLATS: Record<string, string> = { Db:'C#', Eb:'D#', Gb:'F#', Ab:'G#', Bb:'A#', Cb:'B', Fb:'E' };
export function transposePart(part: string, steps: number) {
  return part.replace(/^([A-G](?:#|b)?)/, (_, root: string) => {
    const i = SHARPS.indexOf(FLATS[root] || root); return i < 0 ? root : SHARPS[(i + steps + 120) % 12];
  });
}
export function transposeChord(chord: string, steps: number) {
  return chord.split('/').map(part => transposePart(part, steps)).join('/');
}
export function chordPadding(position: number, previousEnd: number) { return Math.max(position, previousEnd + 1); }

export function noteFromFrequency(hz: number) {
  if (!Number.isFinite(hz) || hz < 55 || hz > 1400) return null;
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return { name: `${names[(midi % 12 + 12) % 12]}${Math.floor(midi / 12) - 1}`, cents: Math.round(1200 * Math.log2(hz / (440 * 2 ** ((midi - 69) / 12)))) };
}

export function autoCorrelate(buffer: Float32Array, sampleRate: number) {
  let rms = 0; for (const x of buffer) rms += x * x;
  if (Math.sqrt(rms / buffer.length) < .01) return null;
  let bestOffset = -1, best = 0;
  for (let offset = 20; offset < Math.min(1600, buffer.length / 2); offset++) {
    let correlation = 0;
    for (let i = 0; i < buffer.length - offset; i++) correlation += buffer[i] * buffer[i + offset];
    correlation /= buffer.length - offset;
    if (correlation > best) { best = correlation; bestOffset = offset; }
  }
  return best > .08 ? sampleRate / bestOffset : null;
}
