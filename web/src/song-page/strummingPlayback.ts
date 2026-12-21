/**
 * WebAudio synthesis and lookahead playback controller for song-page strumming patterns.
 *
 * Timing derivation:
 * - `bpm` is quarter-note beats per minute (`beatSeconds = 60 / bpm`).
 * - A pattern's `denominator` counts the total slots in one bar, and `isTriplet`
 *   distinguishes triplet subdivisions (`beatSize = 3`, e.g. `1 & a 2 & a ...`)
 *   from straight subdivisions (`beatSize = 1, 2, or 4`).
 * - In 4/4 patterns (the dominant UG case), `denominator` is 4, 8, 16, or 12 (with
 *   `isTriplet = true`), so `slotsPerBeat = denominator / 4 === beatSize`, and:
 *       slotSeconds = (60 / bpm) * (4 / denominator) = (60 / bpm) / beatSize
 *   Notice `isTriplet` does NOT apply an extra 2/3 multiplier when `denominator` already
 *   counts all 12 triplet slots in a 4-beat bar (`4 / 12 = 1 / 3` beat per slot).
 * - Using `beatSize = strummingSlotsPerBeat(denominator, isTriplet)` keeps that exact
 *   formula for all 4/4 meters while also keeping non-4/4 meters (3/4 with `denominator = 6`
 *   or `12` non-triplet, 6/8 with `denominator = 6` triplet, 9/8 with `denominator = 9`
 *   triplet, 5/4 with `denominator = 5`) locked to `bpm` beats per minute matching the
 *   rendered beat count labels.
 *
 * Audio synthesis invariants:
 * - Zero external audio assets; all strokes are synthesized via WebAudio.
 * - Downstrokes combine a warm low-mid body thump, 6 staggered low-to-high damped string
 *   plucks, and a bandpass-filtered noise sweep rising low-to-high.
 * - Upstrokes use shorter, brighter, reverse-staggered upper-string plucks and a brighter
 *   descending noise sweep.
 * - Rests schedule silence (no audio nodes); unknown codes schedule a soft muted tick.
 * - Beat 1 of each bar receives a subtle accent.
 * - Master gain staging and a gentle dynamics compressor prevent clipping.
 * - Lookahead scheduling (`setInterval` + `AudioContext.currentTime`) keeps audio rock-steady
 *   and syncs visual slot highlights; stopping immediately fades the active run gain and
 *   clears all pending timers.
 */
import { songBpm } from "../tempo";
import type { NormalizedStrummingPattern, StrumStroke } from "./StrummingPatterns";

export const LOOKAHEAD_INTERVAL_MS = 25;
export const SCHEDULE_AHEAD_SECONDS = 0.12;
export const START_LEAD_SECONDS = 0.02;

const NOISE_BUFFER_SECONDS = 0.35;
const MASTER_GAIN_LEVEL = 0.65;
const STOP_FADE_SECONDS = 0.012;
const DOWNSTROKE_STRING_FREQS = [110, 147, 196, 247, 330, 440] as const;
const UPSTROKE_STRING_FREQS = [440, 330, 247, 196] as const;

export type StrumAudioParamLike = {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
  cancelScheduledValues(cancelTime: number): unknown;
};

export type StrumAudioNodeLike = {
  connect(destination: StrumAudioNodeLike): unknown;
  disconnect?(): void;
};

export type StrumGainNodeLike = StrumAudioNodeLike & {
  gain: StrumAudioParamLike;
};

export type StrumOscillatorNodeLike = StrumAudioNodeLike & {
  type: OscillatorType;
  frequency: StrumAudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
};

export type StrumBiquadFilterNodeLike = StrumAudioNodeLike & {
  type: BiquadFilterType;
  frequency: StrumAudioParamLike;
  Q: StrumAudioParamLike;
};

export type StrumAudioBufferLike = {
  length: number;
  sampleRate: number;
  getChannelData(channel: number): Float32Array;
};

export type StrumAudioBufferSourceNodeLike = StrumAudioNodeLike & {
  buffer: StrumAudioBufferLike | null;
  start(when?: number, offset?: number, duration?: number): void;
  stop(when?: number): void;
};

export type StrumCompressorNodeLike = StrumAudioNodeLike & {
  threshold: StrumAudioParamLike;
  knee: StrumAudioParamLike;
  ratio: StrumAudioParamLike;
  attack: StrumAudioParamLike;
  release: StrumAudioParamLike;
};

export type StrumAudioContextLike = {
  currentTime: number;
  sampleRate: number;
  state?: string;
  destination: StrumAudioNodeLike;
  resume(): Promise<void>;
  close(): Promise<void>;
  createGain(): StrumGainNodeLike;
  createOscillator(): StrumOscillatorNodeLike;
  createBiquadFilter(): StrumBiquadFilterNodeLike;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): StrumAudioBufferLike;
  createBufferSource(): StrumAudioBufferSourceNodeLike;
  createDynamicsCompressor?(): StrumCompressorNodeLike;
};

export type PlayableStrumSlot = {
  /** Flat 0-based index across the full pattern. */
  index: number;
  /** 0-based bar index within the pattern. */
  barIndex: number;
  /** 0-based slot index within its bar (`0` = beat 1 of the bar). */
  slotIndexInBar: number;
  stroke: StrumStroke;
  isBarDownbeat: boolean;
};

export type StrummingPlaybackState = {
  playingIndex: number | null;
  activeSlotIndex: number | null;
};

export type StrummingPlaybackController = {
  getState: () => StrummingPlaybackState;
  /** Starts playback for `index`, or stops if `index` is already playing. Returns true if playback started. */
  toggle: (index: number, pattern: NormalizedStrummingPattern) => boolean;
  /** Stops any active playback and clears visual highlight immediately. */
  stop: () => void;
  /** Stops playback and closes the owned AudioContext without emitting further state updates. */
  dispose: () => void;
};

export type StrummingPlaybackOptions = {
  createAudioContext?: () => StrumAudioContextLike | null;
  onPlayStart?: () => void;
  setIntervalFn?: (fn: () => void, ms: number) => ReturnType<typeof setInterval>;
  clearIntervalFn?: (id: ReturnType<typeof setInterval>) => void;
  setTimeoutFn?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
};

type ContextAudioBus = {
  masterGain: StrumGainNodeLike;
  noiseBuffer: StrumAudioBufferLike;
};

const contextBuses = new WeakMap<StrumAudioContextLike, ContextAudioBus>();

/** Returns the number of pattern slots per beat for a given bar denominator and triplet flag. */
export function strummingSlotsPerBeat(denominator: number, isTriplet = false): number {
  const count = Number.isInteger(denominator) && denominator > 0 ? denominator : 8;
  if (isTriplet && count >= 3 && count % 3 === 0) return 3;
  if (count === 16 || (count >= 12 && count % 4 === 0)) return 4;
  if (count >= 6 && count % 2 === 0) return 2;
  return 1;
}

/**
 * Computes one strumming slot's duration in seconds from `bpm`, `denominator`, and `isTriplet`.
 * Returns `null` when `bpm` is not a usable positive tempo.
 */
export function strummingSlotDurationSeconds(
  bpm: number | undefined,
  denominator: number,
  isTriplet = false,
): number | null {
  const usableBpm = songBpm(bpm);
  if (usableBpm === undefined) return null;
  const slotsPerBeat = strummingSlotsPerBeat(denominator, isTriplet);
  return 60 / usableBpm / slotsPerBeat;
}

/** Flattens a normalized pattern's bars and beats into an ordered playback slot sequence. */
export function flattenStrummingPattern(
  pattern: NormalizedStrummingPattern,
): PlayableStrumSlot[] {
  const slots: PlayableStrumSlot[] = [];
  let flatIndex = 0;
  for (let barIndex = 0; barIndex < pattern.bars.length; barIndex += 1) {
    const bar = pattern.bars[barIndex];
    let slotIndexInBar = 0;
    for (const beat of bar.beats) {
      for (const slot of beat.slots) {
        slots.push({
          index: flatIndex,
          barIndex,
          slotIndexInBar,
          stroke: slot.stroke,
          isBarDownbeat: slotIndexInBar === 0,
        });
        flatIndex += 1;
        slotIndexInBar += 1;
      }
    }
  }
  return slots;
}

/** Creates a deterministic pseudo-random white-noise buffer so synthesis stays repeatable and asset-free. */
function createNoiseBuffer(context: StrumAudioContextLike): StrumAudioBufferLike {
  const sampleRate = Math.max(8_000, Math.round(context.sampleRate || 44_100));
  const length = Math.max(1, Math.round(sampleRate * NOISE_BUFFER_SECONDS));
  const buffer = context.createBuffer(1, length, sampleRate);
  const channel = buffer.getChannelData(0);
  let state = 0x12345678;
  for (let i = 0; i < length; i += 1) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    channel[i] = (state / 0x80000000) - 1;
  }
  return buffer;
}

function getContextAudioBus(context: StrumAudioContextLike): ContextAudioBus {
  const existing = contextBuses.get(context);
  if (existing) return existing;

  const masterGain = context.createGain();
  masterGain.gain.value = MASTER_GAIN_LEVEL;

  if (typeof context.createDynamicsCompressor === "function") {
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 12;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;
    masterGain.connect(compressor);
    compressor.connect(context.destination);
  } else {
    masterGain.connect(context.destination);
  }

  const bus: ContextAudioBus = {
    masterGain,
    noiseBuffer: createNoiseBuffer(context),
  };
  contextBuses.set(context, bus);
  return bus;
}

export type ScheduleStrokeOptions = {
  isBarDownbeat: boolean;
  slotDuration: number;
  noiseBuffer?: StrumAudioBufferLike;
  strokeCounter?: number;
};

/**
 * Schedules WebAudio synthesis for a single strumming slot at `when` (AudioContext seconds).
 * Returns `true` when audio nodes were scheduled, or `false` for silence (`rest`).
 */
export function scheduleStrumStroke(
  context: StrumAudioContextLike,
  destination: StrumAudioNodeLike,
  stroke: StrumStroke,
  when: number,
  options: ScheduleStrokeOptions,
): boolean {
  if (stroke === "rest") return false;

  const noiseBuffer = options.noiseBuffer ?? getContextAudioBus(context).noiseBuffer;
  const accent = options.isBarDownbeat ? 1.25 : 1.0;
  const slotDuration = Math.max(0.05, options.slotDuration);
  const noiseOffset = ((options.strokeCounter ?? 0) * 0.037) % (NOISE_BUFFER_SECONDS * 0.5);

  if (stroke === "down") {
    const spread = Math.min(0.036, slotDuration * 0.45);
    scheduleBodyThump(context, destination, when, {
      startHz: 165,
      endHz: 92,
      peakGain: 0.24 * accent,
      duration: 0.085,
    });
    scheduleStringPlucks(context, destination, when, {
      frequencies: DOWNSTROKE_STRING_FREQS,
      spread,
      lowpassHz: 2200,
      peakGain: 0.052 * accent,
      decay: Math.min(0.068, slotDuration * 0.8),
    });
    scheduleNoiseBrush(context, destination, noiseBuffer, when, {
      startHz: 900,
      endHz: 2400,
      q: 1.4,
      peakGain: 0.22 * accent,
      attack: 0.008,
      duration: spread + 0.045,
      offset: noiseOffset,
    });
    return true;
  }

  if (stroke === "up") {
    const spread = Math.min(0.024, slotDuration * 0.35);
    scheduleBodyThump(context, destination, when, {
      startHz: 220,
      endHz: 145,
      peakGain: 0.07 * accent,
      duration: 0.042,
    });
    scheduleStringPlucks(context, destination, when, {
      frequencies: UPSTROKE_STRING_FREQS,
      spread,
      lowpassHz: 3400,
      peakGain: 0.044 * accent,
      decay: Math.min(0.046, slotDuration * 0.65),
    });
    scheduleNoiseBrush(context, destination, noiseBuffer, when, {
      startHz: 3400,
      endHz: 2100,
      q: 1.6,
      peakGain: 0.19 * accent,
      attack: 0.005,
      duration: spread + 0.032,
      offset: noiseOffset,
    });
    return true;
  }

  // Unknown UG stroke code: short, soft palm-muted percussive tick.
  scheduleBodyThump(context, destination, when, {
    startHz: 135,
    endHz: 80,
    peakGain: 0.08 * accent,
    duration: 0.028,
  });
  scheduleNoiseBrush(context, destination, noiseBuffer, when, {
    startHz: 1500,
    endHz: 1200,
    q: 2.5,
    peakGain: 0.11 * accent,
    attack: 0.003,
    duration: 0.026,
    offset: noiseOffset,
  });
  return true;
}

function scheduleBodyThump(
  context: StrumAudioContextLike,
  destination: StrumAudioNodeLike,
  when: number,
  config: { startHz: number; endHz: number; peakGain: number; duration: number },
) {
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(config.startHz, when);
  osc.frequency.exponentialRampToValueAtTime(config.endHz, when + config.duration * 0.65);

  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(config.peakGain, when + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + config.duration);

  osc.connect(gain);
  gain.connect(destination);
  osc.start(when);
  osc.stop(when + config.duration + 0.008);
}

function scheduleStringPlucks(
  context: StrumAudioContextLike,
  destination: StrumAudioNodeLike,
  when: number,
  config: {
    frequencies: readonly number[];
    spread: number;
    lowpassHz: number;
    peakGain: number;
    decay: number;
  },
) {
  const toneFilter = context.createBiquadFilter();
  toneFilter.type = "lowpass";
  toneFilter.frequency.setValueAtTime(config.lowpassHz, when);
  toneFilter.Q.setValueAtTime(0.8, when);
  toneFilter.connect(destination);

  const count = config.frequencies.length;
  const step = count > 1 ? config.spread / (count - 1) : 0;
  for (let i = 0; i < count; i += 1) {
    const start = when + i * step;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(config.frequencies[i], start);

    const stringWeight = 1 - (i / Math.max(1, count)) * 0.22;
    const peak = Math.max(0.001, config.peakGain * stringWeight);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + config.decay);

    osc.connect(gain);
    gain.connect(toneFilter);
    osc.start(start);
    osc.stop(start + config.decay + 0.008);
  }
}

function scheduleNoiseBrush(
  context: StrumAudioContextLike,
  destination: StrumAudioNodeLike,
  noiseBuffer: StrumAudioBufferLike,
  when: number,
  config: {
    startHz: number;
    endHz: number;
    q: number;
    peakGain: number;
    attack: number;
    duration: number;
    offset: number;
  },
) {
  const source = context.createBufferSource();
  source.buffer = noiseBuffer;

  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.setValueAtTime(config.q, when);
  filter.frequency.setValueAtTime(config.startHz, when);
  filter.frequency.exponentialRampToValueAtTime(config.endHz, when + config.duration);

  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(config.peakGain, when + config.attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + config.duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(when, config.offset, config.duration + 0.01);
}

function createDefaultAudioContext(): StrumAudioContextLike | null {
  if (typeof globalThis === "undefined") return null;
  const AudioContextCtor = (
    globalThis as { AudioContext?: new () => StrumAudioContextLike }
  ).AudioContext;
  return typeof AudioContextCtor === "function" ? new AudioContextCtor() : null;
}

/** Creates a controller managing single-pattern looping lookahead playback and synced slot highlights. */
export function createStrummingPlaybackController(
  onStateChange: (state: StrummingPlaybackState) => void,
  options: StrummingPlaybackOptions = {},
): StrummingPlaybackController {
  const createAudioContext = options.createAudioContext ?? createDefaultAudioContext;
  const setIntervalFn = options.setIntervalFn ?? ((fn, ms) => globalThis.setInterval(fn, ms));
  const clearIntervalFn = options.clearIntervalFn ?? ((id) => globalThis.clearInterval(id));
  const setTimeoutFn = options.setTimeoutFn ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
  const clearTimeoutFn = options.clearTimeoutFn ?? ((id) => globalThis.clearTimeout(id));

  let state: StrummingPlaybackState = { playingIndex: null, activeSlotIndex: null };
  let disposed = false;
  let generation = 0;
  let audioContext: StrumAudioContextLike | null = null;
  let activeRunGain: StrumGainNodeLike | null = null;
  let schedulerId: ReturnType<typeof setInterval> | null = null;
  const pendingUiTimers = new Set<ReturnType<typeof setTimeout>>();

  const emit = (next: StrummingPlaybackState) => {
    if (disposed) return;
    if (
      state.playingIndex === next.playingIndex &&
      state.activeSlotIndex === next.activeSlotIndex
    ) {
      return;
    }
    state = next;
    onStateChange(state);
  };

  const clearScheduledWork = () => {
    if (schedulerId !== null) {
      clearIntervalFn(schedulerId);
      schedulerId = null;
    }
    for (const timer of pendingUiTimers) {
      clearTimeoutFn(timer);
    }
    pendingUiTimers.clear();
    if (activeRunGain && audioContext) {
      const now = audioContext.currentTime;
      const runGain = activeRunGain;
      activeRunGain = null;
      runGain.gain.cancelScheduledValues(now);
      runGain.gain.setValueAtTime(runGain.gain.value, now);
      runGain.gain.linearRampToValueAtTime(0, now + STOP_FADE_SECONDS);
    }
  };

  const stopInternal = (notify: boolean) => {
    generation += 1;
    clearScheduledWork();
    if (notify) {
      emit({ playingIndex: null, activeSlotIndex: null });
    } else {
      state = { playingIndex: null, activeSlotIndex: null };
    }
  };

  const startLoop = (
    runGeneration: number,
    index: number,
    context: StrumAudioContextLike,
    slots: PlayableStrumSlot[],
    slotDuration: number,
  ) => {
    if (disposed || runGeneration !== generation) return;

    const bus = getContextAudioBus(context);
    const runGain = context.createGain();
    runGain.gain.value = 1;
    runGain.connect(bus.masterGain);
    activeRunGain = runGain;

    let nextNoteTime = context.currentTime + START_LEAD_SECONDS;
    let nextSlotOffset = 0;
    let strokeCounter = 0;

    const scheduleVisualSlot = (slotIndex: number, scheduledTime: number) => {
      const delayMs = Math.max(0, Math.round((scheduledTime - context.currentTime) * 1000));
      if (delayMs === 0) {
        if (!disposed && runGeneration === generation) {
          emit({ playingIndex: index, activeSlotIndex: slotIndex });
        }
        return;
      }
      const timer = setTimeoutFn(() => {
        pendingUiTimers.delete(timer);
        if (disposed || runGeneration !== generation) return;
        emit({ playingIndex: index, activeSlotIndex: slotIndex });
      }, delayMs);
      pendingUiTimers.add(timer);
    };

    const tick = () => {
      if (disposed || runGeneration !== generation) return;
      const now = context.currentTime;
      // Guard against runaway catch-up if timers were throttled in a background tab.
      if (nextNoteTime < now - slotDuration) {
        nextNoteTime = now + START_LEAD_SECONDS;
      }
      while (nextNoteTime < now + SCHEDULE_AHEAD_SECONDS) {
        const slot = slots[nextSlotOffset];
        scheduleStrumStroke(context, runGain, slot.stroke, nextNoteTime, {
          isBarDownbeat: slot.isBarDownbeat,
          slotDuration,
          noiseBuffer: bus.noiseBuffer,
          strokeCounter,
        });
        scheduleVisualSlot(slot.index, nextNoteTime);
        nextNoteTime += slotDuration;
        nextSlotOffset = (nextSlotOffset + 1) % slots.length;
        strokeCounter += 1;
      }
    };

    tick();
    schedulerId = setIntervalFn(tick, LOOKAHEAD_INTERVAL_MS);
  };

  return {
    getState: () => state,

    toggle(index, pattern) {
      if (disposed) return false;
      if (state.playingIndex === index) {
        stopInternal(true);
        return false;
      }

      const slotDuration = strummingSlotDurationSeconds(
        pattern.bpm,
        pattern.denominator,
        pattern.isTriplet,
      );
      const slots = flattenStrummingPattern(pattern);
      if (slotDuration === null || slots.length === 0) {
        stopInternal(true);
        return false;
      }

      stopInternal(false);
      const runGeneration = generation;

      const context = audioContext ?? createAudioContext();
      if (!context) {
        emit({ playingIndex: null, activeSlotIndex: null });
        return false;
      }
      audioContext = context;

      options.onPlayStart?.();
      emit({ playingIndex: index, activeSlotIndex: null });

      if (context.state === "running") {
        startLoop(runGeneration, index, context, slots, slotDuration);
      } else {
        void Promise.resolve(context.resume()).then(
          () => {
            startLoop(runGeneration, index, context, slots, slotDuration);
          },
          () => {
            if (!disposed && runGeneration === generation) {
              stopInternal(true);
            }
          },
        );
      }
      return true;
    },

    stop() {
      if (disposed) return;
      stopInternal(true);
    },

    dispose() {
      disposed = true;
      stopInternal(false);
      if (audioContext) {
        const contextToClose = audioContext;
        audioContext = null;
        void Promise.resolve(contextToClose.close()).catch(() => undefined);
      }
    },
  };
}
