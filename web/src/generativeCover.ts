/**
 * Deterministic generative cover artwork engine.
 *
 * Separates palette seeding (`themeId`) from curve geometry (`geometryId`) so
 * songs on the same album share a color palette while varying in shape, and
 * playlists and artists keep stable artwork from their own identities.
 *
 * Rendering accumulates 75 domain-warped parametric curves into a linear HDR
 * buffer, adds multi-radius bloom, applies exponential tonemapping
 * (`1 - exp(-x * 1.35)`) and a radial vignette, then encodes a canvas data URL
 * cached in a bounded LRU and scheduled during browser idle slices.
 */

export const CURVE_COUNT = 75;
export const PALETTE_HUE_OFFSETS = [0.08, 0.15, 0.32, 0.45] as const;
export const TONEMAP_EXPOSURE = 1.35;
export const DEFAULT_COVER_SIZE = 256;
export const LARGE_COVER_SIZE = 512;
export const DEFAULT_COVER_CACHE_MAX_ENTRIES = 160;

export type RgbColor = readonly [number, number, number];

export type CoverSeed = {
  themeId: string;
  geometryId: string;
};

export type SongCoverSeedInput = {
  id?: string;
  title?: string;
  artist?: string;
  album?: string;
};

export type PlaylistCoverSeedInput = {
  id?: string;
  name?: string;
};

export type CoverPalette = {
  themeId: string;
  baseHue: number;
  offsetMagnitude: (typeof PALETTE_HUE_OFFSETS)[number];
  hueOffset: number;
  bg: RgbColor;
  cLow: RgbColor;
  cMid: RgbColor;
  cHigh: RgbColor;
};

export type SeededRng = {
  next: () => number;
  range: (min: number, max: number) => number;
  int: (min: number, maxInclusive: number) => number;
  pick: <T>(items: readonly T[]) => T;
  chance: (probability: number) => boolean;
};

export type CoverCache = {
  get: (key: string) => string | undefined;
  set: (key: string, dataUrl: string) => void;
  has: (key: string) => boolean;
  delete: (key: string) => boolean;
  clear: () => void;
  size: () => number;
};

type IdleDeadlineLike = { timeRemaining: () => number };
type IdleWindow = Window & {
  requestIdleCallback?: (
    callback: (deadline: IdleDeadlineLike) => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
};

type WarpPass = {
  freqA: number;
  freqB: number;
  phaseA: number;
  phaseB: number;
  amp: number;
  radialK: number;
  radialFreq: number;
  radialPhase: number;
  radialAmp: number;
  swirl: number;
};

const clamp01 = (value: number): number => (value <= 0 ? 0 : value >= 1 ? 1 : value);

/** Normalizes text parts so case, Unicode form, and whitespace do not alter artwork identity. */
export function normalizeSeedPart(value?: string): string {
  return value ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

/** Extracts a single display initial safely across BMP and surrogate-pair Unicode characters. */
export function coverInitial(text?: string): string {
  const trimmed = text?.trim();
  if (!trimmed) return '';
  return Array.from(trimmed)[0]?.toLocaleUpperCase() ?? '';
}

/** Deterministic 32-bit FNV-1a hash with Murmur3 avalanche finalization. */
export function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  const normalized = input.normalize('NFKC');
  for (let i = 0; i < normalized.length; i += 1) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Deterministic Mulberry32 PRNG producing values in `[0, 1)`. */
export function createRng(seed: number): SeededRng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const range = (min: number, max: number): number => min + next() * (max - min);
  const int = (min: number, maxInclusive: number): number => {
    const lo = Math.ceil(min);
    const hi = Math.floor(maxInclusive);
    return lo + Math.floor(next() * (hi - lo + 1));
  };
  const pick = <T>(items: readonly T[]): T =>
    items[Math.min(items.length - 1, Math.floor(next() * items.length))];
  const chance = (probability: number): boolean => next() < probability;
  return { next, range, int, pick, chance };
}

/**
 * Resolves theme and geometry seeds for a song cover.
 *
 * Theme uses artist + album so songs on the same album share a palette.
 * Geometry uses the song title (falling back to song id when untitled) so each
 * track gets distinct curves while the same song keeps identical artwork.
 */
export function songCoverSeed(input: SongCoverSeedInput): CoverSeed {
  const artist = normalizeSeedPart(input.artist);
  const album = normalizeSeedPart(input.album);
  const title = normalizeSeedPart(input.title);
  const id = normalizeSeedPart(input.id);

  const themeCore = artist || album ? `${artist}\0${album}` : title || id || 'song';
  const geometryCore = title || id || themeCore;

  return {
    themeId: `album:${themeCore}`,
    geometryId: `song:${artist ? `${artist}\0` : ''}${geometryCore}`,
  };
}

/** Resolves theme and geometry seeds for a playlist from its id or name. */
export function playlistCoverSeed(input: PlaylistCoverSeedInput): CoverSeed {
  const id = normalizeSeedPart(input.id);
  const name = normalizeSeedPart(input.name);
  const key = id || name || 'playlist';
  const seed = `playlist:${key}`;
  return { themeId: seed, geometryId: seed };
}

/** Resolves theme and geometry seeds for an artist from their name. */
export function artistCoverSeed(artist: string): CoverSeed {
  const key = normalizeSeedPart(artist) || 'artist';
  const seed = `artist:${key}`;
  return { themeId: seed, geometryId: seed };
}

/** Builds a stable LRU cache key for a cover seed and target pixel size. */
export function coverCacheKey(seed: CoverSeed, size: number): string {
  return `${Math.round(size)}|${seed.themeId}|${seed.geometryId}`;
}

/** Converts HSV (`h` wraps in `[0, 1)`, `s` and `v` in `[0, 1]`) to normalized RGB floats. */
export function hsvToRgb(h: number, s: number, v: number): RgbColor {
  const hue = ((h % 1) + 1) % 1;
  const sat = clamp01(s);
  const val = clamp01(v);
  const scaled = hue * 6;
  const sector = Math.floor(scaled);
  const frac = scaled - sector;
  const p = val * (1 - sat);
  const q = val * (1 - frac * sat);
  const t = val * (1 - (1 - frac) * sat);

  switch (sector % 6) {
    case 0:
      return [val, t, p];
    case 1:
      return [q, val, p];
    case 2:
      return [p, val, t];
    case 3:
      return [p, q, val];
    case 4:
      return [t, p, val];
    default:
      return [val, p, q];
  }
}

/** Generates a deterministic dark-ground HSV palette from `themeId`. */
export function generateCoverPalette(themeId: string): CoverPalette {
  const rng = createRng(hashString(`palette:${themeId}`));
  const baseHue = rng.next();
  const offsetMagnitude = rng.pick(PALETTE_HUE_OFFSETS);
  const hueOffset = rng.chance(0.5) ? offsetMagnitude : -offsetMagnitude;

  const bg = hsvToRgb(
    baseHue + hueOffset * 0.15,
    rng.range(0.32, 0.54),
    rng.range(0.04, 0.085),
  );
  const cLow = hsvToRgb(
    baseHue,
    rng.range(0.7, 0.9),
    rng.range(0.44, 0.64),
  );
  const cMid = hsvToRgb(
    baseHue + hueOffset * 0.55,
    rng.range(0.72, 0.94),
    rng.range(0.74, 0.92),
  );
  const cHigh = hsvToRgb(
    baseHue + hueOffset,
    rng.range(0.36, 0.62),
    rng.range(0.92, 1.0),
  );

  return {
    themeId,
    baseHue,
    offsetMagnitude,
    hueOffset,
    bg,
    cLow,
    cMid,
    cHigh,
  };
}

function rgbToCss(color: RgbColor, alpha = 1): string {
  const r = Math.round(clamp01(color[0]) * 255);
  const g = Math.round(clamp01(color[1]) * 255);
  const b = Math.round(clamp01(color[2]) * 255);
  return alpha >= 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha.toFixed(2)})`;
}

/**
 * Builds a dark CSS fallback gradient from a cover's deterministic palette so
 * thumbnails look cohesive while idle canvas rendering completes or when canvas
 * is unavailable.
 */
export function paletteFallbackGradient(seed: CoverSeed): string {
  const palette = generateCoverPalette(seed.themeId);
  const geoHash = hashString(`fallback:${seed.geometryId}`);
  const angle = geoHash % 360;
  const cx = 25 + ((geoHash >>> 9) % 51);
  const cy = 25 + ((geoHash >>> 16) % 51);
  return `radial-gradient(circle at ${cx}% ${cy}%, ${rgbToCss(palette.cMid, 0.42)} 0%, ${rgbToCss(palette.cLow, 0.24)} 48%, ${rgbToCss(palette.bg)} 100%), linear-gradient(${angle}deg, ${rgbToCss(palette.bg)}, ${rgbToCss(palette.cLow, 0.35)})`;
}

/** Exponential HDR tonemapper (`1 - exp(-x * 1.35)`). */
export function tonemapChannel(value: number): number {
  if (value <= 0) return 0;
  return 1 - Math.exp(-value * TONEMAP_EXPOSURE);
}

/** Radial corner darkening factor for normalized coordinates `nx, ny` in `[-1, 1]`. */
export function vignetteFactor(nx: number, ny: number): number {
  const r2 = nx * nx + ny * ny;
  return Math.max(0.26, 1 - 0.38 * r2);
}

function samplePercentile(values: Float32Array, p: number): number {
  const total = values.length;
  if (total === 0) return 0;
  const maxSample = 2048;
  const stride = Math.max(1, Math.floor(total / maxSample));
  const count = Math.ceil(total / stride);
  const sample = new Float32Array(count);
  let out = 0;
  for (let i = 0; i < total && out < count; i += stride) {
    sample[out] = values[i];
    out += 1;
  }
  sample.sort();
  const pos = clamp01(p) * (out - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(out - 1, lo + 1);
  const frac = pos - lo;
  return sample[lo] + (sample[hi] - sample[lo]) * frac;
}

function boxBlurHorizontal(
  src: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(1, Math.min(radius, Math.max(1, width - 1)));
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let k = -r; k <= r; k += 1) {
      const cx = k < 0 ? 0 : k >= width ? width - 1 : k;
      const idx = (rowOffset + cx) * 3;
      sr += src[idx];
      sg += src[idx + 1];
      sb += src[idx + 2];
    }
    for (let x = 0; x < width; x += 1) {
      const out = (rowOffset + x) * 3;
      dst[out] = sr * inv;
      dst[out + 1] = sg * inv;
      dst[out + 2] = sb * inv;
      const removeX = x - r < 0 ? 0 : x - r;
      const addX = x + r + 1 >= width ? width - 1 : x + r + 1;
      const remIdx = (rowOffset + removeX) * 3;
      const addIdx = (rowOffset + addX) * 3;
      sr += src[addIdx] - src[remIdx];
      sg += src[addIdx + 1] - src[remIdx + 1];
      sb += src[addIdx + 2] - src[remIdx + 2];
    }
  }
}

function boxBlurVertical(
  src: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(1, Math.min(radius, Math.max(1, height - 1)));
  const inv = 1 / (2 * r + 1);
  for (let x = 0; x < width; x += 1) {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let k = -r; k <= r; k += 1) {
      const cy = k < 0 ? 0 : k >= height ? height - 1 : k;
      const idx = (cy * width + x) * 3;
      sr += src[idx];
      sg += src[idx + 1];
      sb += src[idx + 2];
    }
    for (let y = 0; y < height; y += 1) {
      const out = (y * width + x) * 3;
      dst[out] = sr * inv;
      dst[out + 1] = sg * inv;
      dst[out + 2] = sb * inv;
      const removeY = y - r < 0 ? 0 : y - r;
      const addY = y + r + 1 >= height ? height - 1 : y + r + 1;
      const remIdx = (removeY * width + x) * 3;
      const addIdx = (addY * width + x) * 3;
      sr += src[addIdx] - src[remIdx];
      sg += src[addIdx + 1] - src[remIdx + 1];
      sb += src[addIdx + 2] - src[remIdx + 2];
    }
  }
}

function blurRgb(
  src: Float32Array,
  temp: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  radius: number,
): void {
  boxBlurHorizontal(src, temp, width, height, radius);
  boxBlurVertical(temp, dst, width, height, radius);
  boxBlurHorizontal(dst, temp, width, height, radius);
  boxBlurVertical(temp, dst, width, height, radius);
}

function addBloom(hdr: Float32Array, size: number): void {
  const half = Math.max(1, Math.floor(size / 2));
  const down = new Float32Array(half * half * 3);
  const scale = size / half;

  for (let hy = 0; hy < half; hy += 1) {
    const sy0 = Math.min(size - 1, Math.floor(hy * scale));
    const sy1 = Math.min(size - 1, sy0 + 1);
    for (let hx = 0; hx < half; hx += 1) {
      const sx0 = Math.min(size - 1, Math.floor(hx * scale));
      const sx1 = Math.min(size - 1, sx0 + 1);
      const i00 = (sy0 * size + sx0) * 3;
      const i10 = (sy0 * size + sx1) * 3;
      const i01 = (sy1 * size + sx0) * 3;
      const i11 = (sy1 * size + sx1) * 3;
      const out = (hy * half + hx) * 3;
      down[out] = 0.25 * (hdr[i00] + hdr[i10] + hdr[i01] + hdr[i11]);
      down[out + 1] = 0.25 * (hdr[i00 + 1] + hdr[i10 + 1] + hdr[i01 + 1] + hdr[i11 + 1]);
      down[out + 2] = 0.25 * (hdr[i00 + 2] + hdr[i10 + 2] + hdr[i01 + 2] + hdr[i11 + 2]);
    }
  }

  const temp = new Float32Array(down.length);
  const tight = new Float32Array(down.length);
  const wide = new Float32Array(down.length);
  const tightRadius = Math.max(1, Math.round(half * 0.024));
  const wideRadius = Math.max(2, Math.round(half * 0.085));

  blurRgb(down, temp, tight, half, half, tightRadius);
  blurRgb(down, temp, wide, half, half, wideRadius);

  const halfOverSize = half / size;
  for (let y = 0; y < size; y += 1) {
    const fy = Math.max(0, Math.min(half - 1, (y + 0.5) * halfOverSize - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(half - 1, y0 + 1);
    const wy = fy - y0;
    const wy0 = 1 - wy;

    for (let x = 0; x < size; x += 1) {
      const fx = Math.max(0, Math.min(half - 1, (x + 0.5) * halfOverSize - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(half - 1, x0 + 1);
      const wx = fx - x0;
      const wx0 = 1 - wx;

      const w00 = wx0 * wy0;
      const w10 = wx * wy0;
      const w01 = wx0 * wy;
      const w11 = wx * wy;

      const b00 = (y0 * half + x0) * 3;
      const b10 = (y0 * half + x1) * 3;
      const b01 = (y1 * half + x0) * 3;
      const b11 = (y1 * half + x1) * 3;
      const dst = (y * size + x) * 3;

      for (let c = 0; c < 3; c += 1) {
        const tightVal =
          tight[b00 + c] * w00 +
          tight[b10 + c] * w10 +
          tight[b01 + c] * w01 +
          tight[b11 + c] * w11;
        const wideVal =
          wide[b00 + c] * w00 +
          wide[b10 + c] * w10 +
          wide[b01 + c] * w01 +
          wide[b11 + c] * w11;
        hdr[dst + c] += tightVal * 0.48 + wideVal * 0.36;
      }
    }
  }
}

function splatPixel(
  hdr: Float32Array,
  size: number,
  px: number,
  py: number,
  r: number,
  g: number,
  b: number,
  weight: number,
): void {
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  if (x0 < -1 || y0 < -1 || x0 >= size || y0 >= size) return;
  const fx = px - x0;
  const fy = py - y0;
  const fx0 = 1 - fx;
  const fy0 = 1 - fy;

  if (y0 >= 0 && y0 < size) {
    const row = y0 * size;
    if (x0 >= 0 && x0 < size) {
      const w = weight * fx0 * fy0;
      const idx = (row + x0) * 3;
      hdr[idx] += r * w;
      hdr[idx + 1] += g * w;
      hdr[idx + 2] += b * w;
    }
    const x1 = x0 + 1;
    if (x1 >= 0 && x1 < size) {
      const w = weight * fx * fy0;
      const idx = (row + x1) * 3;
      hdr[idx] += r * w;
      hdr[idx + 1] += g * w;
      hdr[idx + 2] += b * w;
    }
  }
  const y1 = y0 + 1;
  if (y1 >= 0 && y1 < size) {
    const row = y1 * size;
    if (x0 >= 0 && x0 < size) {
      const w = weight * fx0 * fy;
      const idx = (row + x0) * 3;
      hdr[idx] += r * w;
      hdr[idx + 1] += g * w;
      hdr[idx + 2] += b * w;
    }
    const x1 = x0 + 1;
    if (x1 >= 0 && x1 < size) {
      const w = weight * fx * fy;
      const idx = (row + x1) * 3;
      hdr[idx] += r * w;
      hdr[idx + 1] += g * w;
      hdr[idx + 2] += b * w;
    }
  }
}

/**
 * Renders deterministic generative cover artwork directly into an RGBA pixel
 * buffer (`size * size * 4` bytes) without touching the DOM.
 */
export function renderCoverPixels(seed: CoverSeed, size = DEFAULT_COVER_SIZE): Uint8ClampedArray {
  const dim = Math.max(16, Math.round(size));
  const palette = generateCoverPalette(seed.themeId);
  const geoRng = createRng(hashString(`geometry:${seed.geometryId}`));

  const samplesPerCurve = dim >= 384 ? 210 : 165;
  const totalPoints = CURVE_COUNT * samplesPerCurve;
  const xs = new Float32Array(totalPoints);
  const ys = new Float32Array(totalPoints);
  const energies = new Float32Array(totalPoints);

  const blend = geoRng.range(0, 1);
  const fx = geoRng.range(1.2, 4.1);
  const fy = geoRng.range(1.2, 4.1);
  const pxPhase = geoRng.range(0, Math.PI * 2);
  const pyPhase = geoRng.range(0, Math.PI * 2);
  const ribbonSpread = geoRng.range(0.85, 1.5);
  const waveAmp = geoRng.range(0.2, 0.62);
  const globalRot = geoRng.range(0, Math.PI * 2);
  const cosR = Math.cos(globalRot);
  const sinR = Math.sin(globalRot);

  const petals = geoRng.int(2, 7);
  const petalAmp = geoRng.range(0.18, 0.52);
  const spiralTwist = geoRng.range(-1.4, 1.4);
  const radialMin = geoRng.range(0.14, 0.34);
  const radialMax = geoRng.range(0.88, 1.24);
  const eccentricity = geoRng.range(0.68, 1.32);
  const invSqrtEcc = 1 / Math.sqrt(eccentricity);

  const warpPassCount = geoRng.int(2, 3);
  const warpPasses: WarpPass[] = Array.from({ length: warpPassCount }, (_, pass) => {
    const freqScale = 1 + pass * 0.35;
    const ampScale = 1 / (1 + pass * 0.25);
    return {
      freqA: geoRng.range(1.1, 2.75) * freqScale,
      freqB: geoRng.range(1.1, 2.75) * freqScale,
      phaseA: geoRng.range(0, Math.PI * 2),
      phaseB: geoRng.range(0, Math.PI * 2),
      amp: geoRng.range(0.18, 0.42) * ampScale,
      radialK: geoRng.int(2, 6),
      radialFreq: geoRng.range(1.5, 3.8),
      radialPhase: geoRng.range(0, Math.PI * 2),
      radialAmp: geoRng.range(0.08, 0.24) * ampScale,
      swirl: geoRng.range(-0.45, 0.45) / (1 + pass * 0.3),
    };
  });

  const twoPi = Math.PI * 2;
  const invCurveDenom = 1 / Math.max(1, CURVE_COUNT - 1);
  const invSampleDenom = 1 / Math.max(1, samplesPerCurve - 1);

  for (let i = 0; i < CURVE_COUNT; i += 1) {
    const u = i * invCurveDenom;
    const v = (u * 2 - 1) * ribbonSpread;
    const baseR = radialMin + u * (radialMax - radialMin);
    const curveOffset = i * samplesPerCurve;

    for (let j = 0; j < samplesPerCurve; j += 1) {
      const t = j * invSampleDenom;
      const s = (t * 2 - 1) * 1.45;
      const cx = s + waveAmp * 0.45 * Math.sin(fy * v * 2.2 + pyPhase + t * 2.5);
      const cy = v + waveAmp * Math.sin(fx * s * 1.8 + pxPhase + u * 3.1);

      const theta = t * twoPi + u * spiralTwist + pxPhase * 0.25;
      const radius = baseR * (1 + petalAmp * Math.sin(petals * theta + pyPhase + u * 2.4));
      const qx = radius * Math.cos(theta) * eccentricity;
      const qy = radius * Math.sin(theta) * invSqrtEcc;

      const x0 = cx * (1 - blend) + qx * blend;
      const y0 = cy * (1 - blend) + qy * blend;
      let x = x0 * cosR - y0 * sinR;
      let y = x0 * sinR + y0 * cosR;
      let energy = 0;

      for (let p = 0; p < warpPassCount; p += 1) {
        const pass = warpPasses[p];
        const r = Math.hypot(x, y) + 1e-6;
        const invR = 1 / r;
        const angle = Math.atan2(y, x);
        const harmonic = Math.sin(pass.radialK * angle + pass.radialFreq * r + pass.radialPhase);
        const sinAY = Math.sin(pass.freqA * y + pass.phaseA);
        const cosBX = Math.cos(pass.freqB * x + pass.phaseB);
        const cosBXMinus = Math.cos(pass.freqB * x - pass.phaseB);
        const swirlTerm = pass.swirl * Math.exp(-r * 0.6);

        const dx =
          pass.amp * (sinAY + 0.5 * cosBXMinus) +
          pass.radialAmp * harmonic * x * invR -
          swirlTerm * y * invR;
        const dy =
          pass.amp * (cosBX - 0.5 * sinAY) +
          pass.radialAmp * harmonic * y * invR +
          swirlTerm * x * invR;

        x += dx;
        y += dy;
        energy += Math.hypot(dx, dy);
      }

      const index = curveOffset + j;
      xs[index] = x;
      ys[index] = y;
      energies[index] = energy;
    }
  }

  const xLow = samplePercentile(xs, 0.025);
  const xHigh = samplePercentile(xs, 0.975);
  const yLow = samplePercentile(ys, 0.025);
  const yHigh = samplePercentile(ys, 0.975);
  const eLow = samplePercentile(energies, 0.05);
  const eHigh = samplePercentile(energies, 0.95);
  const invEnergySpan = 1 / Math.max(eHigh - eLow, 1e-5);

  const centerX = (xLow + xHigh) * 0.5;
  const centerY = (yLow + yHigh) * 0.5;
  const span = Math.max(xHigh - xLow, yHigh - yLow, 1e-4);
  const frameScale = (dim * 0.92) / span;
  const halfDim = dim * 0.5;
  const maxSegmentJump = dim * 0.45;
  const baseIntensity = dim >= 384 ? 0.34 : 0.28;

  const hdr = new Float32Array(dim * dim * 3);
  const [lowR, lowG, lowB] = palette.cLow;
  const [midR, midG, midB] = palette.cMid;
  const [highR, highG, highB] = palette.cHigh;

  for (let i = 0; i < CURVE_COUNT; i += 1) {
    const curveFrac = i * invCurveDenom;
    const curveOffset = i * samplesPerCurve;

    let prevPx = (xs[curveOffset] - centerX) * frameScale + halfDim;
    let prevPy = (ys[curveOffset] - centerY) * frameScale + halfDim;
    let prevE = energies[curveOffset];

    for (let j = 1; j < samplesPerCurve; j += 1) {
      const idx = curveOffset + j;
      const px = (xs[idx] - centerX) * frameScale + halfDim;
      const py = (ys[idx] - centerY) * frameScale + halfDim;
      const curE = energies[idx];

      const dx = px - prevPx;
      const dy = py - prevPy;
      const dist = Math.hypot(dx, dy);

      if (dist > 1e-4 && dist < maxSegmentJump) {
        const t = (j - 0.5) * invSampleDenom;
        const endFade = Math.min(1, t / 0.08, (1 - t) / 0.08);
        const segFade = endFade * (1 - blend) + blend;
        const normEnergy = clamp01(((prevE + curE) * 0.5 - eLow) * invEnergySpan);
        const colorT = clamp01(normEnergy * 0.68 + curveFrac * 0.32);

        let r: number;
        let g: number;
        let b: number;
        if (colorT < 0.5) {
          const local = colorT * 2;
          r = lowR + (midR - lowR) * local;
          g = lowG + (midG - lowG) * local;
          b = lowB + (midB - lowB) * local;
        } else {
          const local = (colorT - 0.5) * 2;
          r = midR + (highR - midR) * local;
          g = midG + (highG - midG) * local;
          b = midB + (highB - midB) * local;
        }

        const steps = Math.max(1, Math.ceil(dist * 1.25));
        const invSteps = 1 / steps;
        const stepLen = dist * invSteps;
        const deposit = baseIntensity * (0.72 + 0.55 * normEnergy) * segFade * stepLen;

        for (let step = 0; step < steps; step += 1) {
          const frac = (step + 0.5) * invSteps;
          splatPixel(hdr, dim, prevPx + dx * frac, prevPy + dy * frac, r, g, b, deposit);
        }
      }

      prevPx = px;
      prevPy = py;
      prevE = curE;
    }
  }

  addBloom(hdr, dim);

  const rgba = new Uint8ClampedArray(dim * dim * 4);
  const [bgR, bgG, bgB] = palette.bg;
  const invDim = 1 / dim;

  for (let y = 0; y < dim; y += 1) {
    const ny = (y + 0.5) * invDim * 2 - 1;
    const row = y * dim;
    for (let x = 0; x < dim; x += 1) {
      const nx = (x + 0.5) * invDim * 2 - 1;
      const vig = vignetteFactor(nx, ny);
      const src = (row + x) * 3;
      const out = (row + x) * 4;
      rgba[out] = Math.round(clamp01(tonemapChannel(hdr[src] + bgR) * vig) * 255);
      rgba[out + 1] = Math.round(clamp01(tonemapChannel(hdr[src + 1] + bgG) * vig) * 255);
      rgba[out + 2] = Math.round(clamp01(tonemapChannel(hdr[src + 2] + bgB) * vig) * 255);
      rgba[out + 3] = 255;
    }
  }

  return rgba;
}

/** Creates a bounded LRU cache keyed by cover seed and pixel size. */
export function createCoverCache(maxEntries = DEFAULT_COVER_CACHE_MAX_ENTRIES): CoverCache {
  const cap = Math.max(1, Math.floor(maxEntries));
  const entries = new Map<string, string>();

  return {
    get(key) {
      const value = entries.get(key);
      if (value === undefined) return undefined;
      entries.delete(key);
      entries.set(key, value);
      return value;
    },

    set(key, dataUrl) {
      if (entries.has(key)) entries.delete(key);
      entries.set(key, dataUrl);
      while (entries.size > cap) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    },

    has(key) {
      return entries.has(key);
    },

    delete(key) {
      return entries.delete(key);
    },

    clear() {
      entries.clear();
    },

    size() {
      return entries.size;
    },
  };
}

export const coverCache = createCoverCache();

let canvasUnavailable = false;

/**
 * Renders a cover onto an offscreen HTML canvas and caches its PNG data URL.
 * Returns `undefined` when canvas 2D rendering is unavailable.
 */
export function renderCoverDataUrl(
  seed: CoverSeed,
  size = DEFAULT_COVER_SIZE,
  cache: CoverCache = coverCache,
): string | undefined {
  const dim = Math.max(16, Math.round(size));
  const key = coverCacheKey(seed, dim);
  const cached = cache.get(key);
  if (cached) return cached;
  if (canvasUnavailable || typeof document === 'undefined') return undefined;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = dim;
    canvas.height = dim;
    const context = canvas.getContext('2d');
    if (!context) {
      canvasUnavailable = true;
      return undefined;
    }
    const pixels = renderCoverPixels(seed, dim);
    const imageData = context.createImageData(dim, dim);
    imageData.data.set(pixels);
    context.putImageData(imageData, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    if (!dataUrl || dataUrl === 'data:,') return undefined;
    cache.set(key, dataUrl);
    return dataUrl;
  } catch {
    canvasUnavailable = true;
    return undefined;
  }
}

type PendingRenderJob = {
  seed: CoverSeed;
  size: number;
  listeners: Set<(dataUrl: string | undefined) => void>;
};

const pendingJobs = new Map<string, PendingRenderJob>();
const pendingOrder: string[] = [];
let idleCancel: (() => void) | undefined;

function scheduleIdleSlice(callback: (deadline: IdleDeadlineLike) => void): () => void {
  if (typeof window !== 'undefined') {
    const win = window as IdleWindow;
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(callback, { timeout: 250 });
      return () => win.cancelIdleCallback?.(id);
    }
  }
  const timer = setTimeout(() => callback({ timeRemaining: () => 12 }), 16);
  return () => clearTimeout(timer);
}

function drainIdleQueue(deadline: IdleDeadlineLike): void {
  idleCancel = undefined;
  let rendered = 0;

  while (pendingOrder.length > 0) {
    const key = pendingOrder.shift()!;
    const job = pendingJobs.get(key);
    if (!job) continue;
    pendingJobs.delete(key);
    if (job.listeners.size === 0) continue;

    const dataUrl = renderCoverDataUrl(job.seed, job.size, coverCache);
    rendered += 1;
    for (const listener of job.listeners) listener(dataUrl);

    if (rendered >= 1 && deadline.timeRemaining() < 12) break;
  }

  if (pendingOrder.length > 0 && !idleCancel) {
    idleCancel = scheduleIdleSlice(drainIdleQueue);
  }
}

/**
 * Enqueues a cover render during browser idle time, deduplicating concurrent
 * requests for the same key and returning a cancellation handle.
 */
export function scheduleCoverDataUrl(
  seed: CoverSeed,
  size: number,
  onReady: (dataUrl: string | undefined) => void,
): () => void {
  const dim = Math.max(16, Math.round(size));
  const key = coverCacheKey(seed, dim);
  const cached = coverCache.get(key);
  if (cached) {
    onReady(cached);
    return () => undefined;
  }
  if (canvasUnavailable || typeof document === 'undefined') {
    return () => undefined;
  }

  let job = pendingJobs.get(key);
  if (!job) {
    job = { seed, size: dim, listeners: new Set() };
    pendingJobs.set(key, job);
    pendingOrder.push(key);
  }
  job.listeners.add(onReady);

  if (!idleCancel) {
    idleCancel = scheduleIdleSlice(drainIdleQueue);
  }

  return () => {
    const active = pendingJobs.get(key);
    if (!active) return;
    active.listeners.delete(onReady);
    if (active.listeners.size === 0) {
      pendingJobs.delete(key);
    }
  };
}
