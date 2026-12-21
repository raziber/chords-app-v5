import { describe, expect, it } from "vitest";
import { normalizeStrummingPattern } from "./StrummingPatterns";
import {
  createStrummingPlaybackController,
  effectiveSlotsPerBar,
  flattenStrummingPattern,
  scheduleStrumStroke,
  strummingSlotDurationSeconds,
  strummingSlotsPerBeat,
  type StrumAudioBufferLike,
  type StrumAudioBufferSourceNodeLike,
  type StrumAudioContextLike,
  type StrumAudioNodeLike,
  type StrumAudioParamLike,
  type StrumBiquadFilterNodeLike,
  type StrumCompressorNodeLike,
  type StrumGainNodeLike,
  type StrumOscillatorNodeLike,
  type StrummingPlaybackState,
} from "./strummingPlayback";

type ParamEvent =
  | { kind: "set"; value: number; time: number }
  | { kind: "linear"; value: number; time: number }
  | { kind: "exp"; value: number; time: number }
  | { kind: "cancel"; time: number };

function paramValue(event: ParamEvent | undefined): number | undefined {
  return event && "value" in event ? event.value : undefined;
}

class MockAudioParam implements StrumAudioParamLike {
  value = 0;
  readonly events: ParamEvent[] = [];

  setValueAtTime(value: number, startTime: number) {
    this.value = value;
    this.events.push({ kind: "set", value, time: startTime });
  }

  linearRampToValueAtTime(value: number, endTime: number) {
    this.value = value;
    this.events.push({ kind: "linear", value, time: endTime });
  }

  exponentialRampToValueAtTime(value: number, endTime: number) {
    this.value = value;
    this.events.push({ kind: "exp", value, time: endTime });
  }

  cancelScheduledValues(cancelTime: number) {
    this.events.push({ kind: "cancel", time: cancelTime });
  }
}

class MockNode implements StrumAudioNodeLike {
  readonly connections: StrumAudioNodeLike[] = [];
  connect(destination: StrumAudioNodeLike) {
    this.connections.push(destination);
    return destination;
  }
  disconnect() {
    this.connections.length = 0;
  }
}

class MockGainNode extends MockNode implements StrumGainNodeLike {
  readonly gain = new MockAudioParam();
}

class MockOscillatorNode extends MockNode implements StrumOscillatorNodeLike {
  type: OscillatorType = "sine";
  readonly frequency = new MockAudioParam();
  startTime?: number;
  stopTime?: number;

  start(when = 0) {
    this.startTime = when;
  }

  stop(when = 0) {
    this.stopTime = when;
  }
}

class MockBiquadFilterNode extends MockNode implements StrumBiquadFilterNodeLike {
  type: BiquadFilterType = "lowpass";
  readonly frequency = new MockAudioParam();
  readonly Q = new MockAudioParam();
}

class MockBufferSourceNode extends MockNode implements StrumAudioBufferSourceNodeLike {
  buffer: StrumAudioBufferLike | null = null;
  startArgs?: { when?: number; offset?: number; duration?: number };
  stopTime?: number;

  start(when?: number, offset?: number, duration?: number) {
    this.startArgs = { when, offset, duration };
  }

  stop(when?: number) {
    this.stopTime = when;
  }
}

class MockCompressorNode extends MockNode implements StrumCompressorNodeLike {
  readonly threshold = new MockAudioParam();
  readonly knee = new MockAudioParam();
  readonly ratio = new MockAudioParam();
  readonly attack = new MockAudioParam();
  readonly release = new MockAudioParam();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class MockAudioContext implements StrumAudioContextLike {
  currentTime = 0;
  sampleRate = 44_100;
  state: string;
  readonly destination = new MockNode();
  readonly gains: MockGainNode[] = [];
  readonly oscillators: MockOscillatorNode[] = [];
  readonly filters: MockBiquadFilterNode[] = [];
  readonly bufferSources: MockBufferSourceNode[] = [];
  readonly compressors: MockCompressorNode[] = [];
  readonly buffers: StrumAudioBufferLike[] = [];
  resumeCalls = 0;
  closeCalls = 0;
  private readonly resumePromise?: Promise<void>;
  createDynamicsCompressor?: () => StrumCompressorNodeLike;

  constructor(options: {
    state?: string;
    resumePromise?: Promise<void>;
    withCompressor?: boolean;
  } = {}) {
    this.state = options.state ?? "running";
    this.resumePromise = options.resumePromise;
    if (options.withCompressor !== false) {
      this.createDynamicsCompressor = () => {
        const node = new MockCompressorNode();
        this.compressors.push(node);
        return node;
      };
    }
  }

  resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.resumePromise) {
      return this.resumePromise.then(() => {
        this.state = "running";
      });
    }
    this.state = "running";
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closeCalls += 1;
    this.state = "closed";
    return Promise.resolve();
  }

  createGain(): StrumGainNodeLike {
    const node = new MockGainNode();
    this.gains.push(node);
    return node;
  }

  createOscillator(): StrumOscillatorNodeLike {
    const node = new MockOscillatorNode();
    this.oscillators.push(node);
    return node;
  }

  createBiquadFilter(): StrumBiquadFilterNodeLike {
    const node = new MockBiquadFilterNode();
    this.filters.push(node);
    return node;
  }

  createBuffer(
    _numberOfChannels: number,
    length: number,
    sampleRate: number,
  ): StrumAudioBufferLike {
    const data = new Float32Array(length);
    const buffer: StrumAudioBufferLike = {
      length,
      sampleRate,
      getChannelData: () => data,
    };
    this.buffers.push(buffer);
    return buffer;
  }

  createBufferSource(): StrumAudioBufferSourceNodeLike {
    const node = new MockBufferSourceNode();
    this.bufferSources.push(node);
    return node;
  }
}

function createFakeClock(context: MockAudioContext) {
  let nowMs = 0;
  let nextId = 1;
  const timeouts = new Map<number, { fn: () => void; dueMs: number }>();
  const intervals = new Map<number, { fn: () => void; periodMs: number; nextDueMs: number }>();

  const setTimeoutFn = (fn: () => void, ms: number) => {
    const id = nextId++;
    timeouts.set(id, { fn, dueMs: nowMs + Math.max(0, ms) });
    return id as unknown as ReturnType<typeof setTimeout>;
  };

  const clearTimeoutFn = (id: ReturnType<typeof setTimeout>) => {
    timeouts.delete(id as unknown as number);
  };

  const setIntervalFn = (fn: () => void, ms: number) => {
    const id = nextId++;
    const periodMs = Math.max(1, ms);
    intervals.set(id, { fn, periodMs, nextDueMs: nowMs + periodMs });
    return id as unknown as ReturnType<typeof setInterval>;
  };

  const clearIntervalFn = (id: ReturnType<typeof setInterval>) => {
    intervals.delete(id as unknown as number);
  };

  const advanceTo = (targetMs: number) => {
    while (true) {
      let nextDue = Infinity;
      let kind: "timeout" | "interval" | null = null;
      let chosenId = -1;

      for (const [id, entry] of timeouts) {
        if (entry.dueMs <= targetMs && entry.dueMs < nextDue) {
          nextDue = entry.dueMs;
          kind = "timeout";
          chosenId = id;
        }
      }
      for (const [id, entry] of intervals) {
        if (entry.nextDueMs <= targetMs && entry.nextDueMs < nextDue) {
          nextDue = entry.nextDueMs;
          kind = "interval";
          chosenId = id;
        }
      }

      if (kind === null) break;
      nowMs = nextDue;
      context.currentTime = nowMs / 1000;

      if (kind === "timeout") {
        const entry = timeouts.get(chosenId);
        timeouts.delete(chosenId);
        entry?.fn();
      } else {
        const entry = intervals.get(chosenId);
        if (entry) {
          entry.nextDueMs += entry.periodMs;
          entry.fn();
        }
      }
    }
    nowMs = targetMs;
    context.currentTime = nowMs / 1000;
  };

  return {
    setTimeoutFn,
    clearTimeoutFn,
    setIntervalFn,
    clearIntervalFn,
    advanceTo,
    pendingTimeouts: () => timeouts.size,
    activeIntervals: () => intervals.size,
  };
}

const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("strumming timing derivation", () => {
  it("computes effective slots/bar using 3/2 triplet scaling when integer", () => {
    expect(effectiveSlotsPerBar(4, false)).toBe(4);
    expect(effectiveSlotsPerBar(8, false)).toBe(8);
    expect(effectiveSlotsPerBar(16, false)).toBe(16);
    expect(effectiveSlotsPerBar(6, false)).toBe(6);
    expect(effectiveSlotsPerBar(12, false)).toBe(12);

    expect(effectiveSlotsPerBar(8, true)).toBe(12);
    expect(effectiveSlotsPerBar(16, true)).toBe(24);
    expect(effectiveSlotsPerBar(4, true)).toBe(6);
    expect(effectiveSlotsPerBar(6, true)).toBe(9);
    expect(effectiveSlotsPerBar(12, true)).toBe(18);
    // Odd denominators cannot scale by 3/2 to an integer and stay unscaled.
    expect(effectiveSlotsPerBar(9, true)).toBe(9);
    expect(effectiveSlotsPerBar(5, true)).toBe(5);
  });

  it("computes exact 4/4 straight and triplet slot durations from base UG denominator", () => {
    expect(strummingSlotsPerBeat(4, false)).toBe(1);
    expect(strummingSlotsPerBeat(8, false)).toBe(2);
    expect(strummingSlotsPerBeat(16, false)).toBe(4);
    expect(strummingSlotsPerBeat(8, true)).toBe(3);
    expect(strummingSlotsPerBeat(16, true)).toBe(6);
    expect(strummingSlotsPerBeat(4, true)).toBe(1.5);

    expect(strummingSlotDurationSeconds(120, 4, false)).toBeCloseTo(0.5, 6);
    expect(strummingSlotDurationSeconds(120, 8, false)).toBeCloseTo(0.25, 6);
    expect(strummingSlotDurationSeconds(120, 16, false)).toBeCloseTo(0.125, 6);
    expect(strummingSlotDurationSeconds(70, 8, false)).toBeCloseTo((60 / 70) * (4 / 8), 6);

    // Triplet eighths: base denominator 8 -> 12 slots/bar, 3 slots/beat -> 4-beat bar = 2.0s at 120 bpm.
    expect(strummingSlotDurationSeconds(120, 8, true)).toBeCloseTo(1 / 6, 6);
    expect(strummingSlotDurationSeconds(120, 8, true)! * 12).toBeCloseTo(2.0, 6);

    // Seaside triplet sixteenths: base denominator 16, bpm 65 -> 24 slots/bar, 6 slots/beat.
    const seasideSlot = strummingSlotDurationSeconds(65, 16, true)!;
    expect(seasideSlot).toBeCloseTo(60 / 65 / 6, 6);
    expect(seasideSlot).toBeCloseTo(0.1538, 4);
    expect(seasideSlot * 24).toBeCloseTo(3.6923, 4);

    // Quarter-note triplets: base denominator 4 -> 6 slots/bar, 1.5 slots/beat -> 4-beat bar = 2.0s at 120 bpm.
    expect(strummingSlotDurationSeconds(120, 4, true)).toBeCloseTo(1 / 3, 6);
    expect(strummingSlotDurationSeconds(120, 4, true)! * 6).toBeCloseTo(2.0, 6);
  });

  it("keeps non-4/4 and fallback meters aligned with their counted beats per minute", () => {
    // 3/4 straight eighths (`1 & 2 & 3 &`): 2 slots per beat.
    expect(strummingSlotsPerBeat(6, false)).toBe(2);
    expect(strummingSlotDurationSeconds(120, 6, false)).toBeCloseTo(0.25, 6);

    // 3/4 straight sixteenths (`1 e & a 2 e & a 3 e & a`): 4 slots per beat.
    expect(strummingSlotsPerBeat(12, false)).toBe(4);
    expect(strummingSlotDurationSeconds(120, 12, false)).toBeCloseTo(0.125, 6);

    // 3/4 triplet eighths (base 6 -> 9 slots/bar, 3 slots/beat, 3-beat bar = 1.5s at 120 bpm).
    expect(strummingSlotsPerBeat(6, true)).toBe(3);
    expect(strummingSlotDurationSeconds(120, 6, true)).toBeCloseTo(1 / 6, 6);
    expect(strummingSlotDurationSeconds(120, 6, true)! * 9).toBeCloseTo(1.5, 6);

    // 3/4 triplet sixteenths (base 12 -> 18 slots/bar, 6 slots/beat, 3-beat bar = 1.5s at 120 bpm).
    expect(strummingSlotsPerBeat(12, true)).toBe(6);
    expect(strummingSlotDurationSeconds(120, 12, true)).toBeCloseTo(1 / 12, 6);
    expect(strummingSlotDurationSeconds(120, 12, true)! * 18).toBeCloseTo(1.5, 6);

    // Odd multiple-of-3 triplet fallback (e.g. 9 -> 9 slots/bar, 3 slots/beat).
    expect(strummingSlotsPerBeat(9, true)).toBe(3);
    expect(strummingSlotDurationSeconds(120, 9, true)).toBeCloseTo(1 / 6, 6);

    // 5/4 quarter notes (`1 2 3 4 5`): 1 slot per beat (straight or unscalable odd triplet).
    expect(strummingSlotsPerBeat(5, false)).toBe(1);
    expect(strummingSlotsPerBeat(5, true)).toBe(1);
    expect(strummingSlotDurationSeconds(120, 5, false)).toBeCloseTo(0.5, 6);
  });

  it("returns null for missing, zero, or invalid BPM values and clamps extreme BPMs", () => {
    expect(strummingSlotDurationSeconds(undefined, 8, false)).toBeNull();
    expect(strummingSlotDurationSeconds(0, 8, false)).toBeNull();
    expect(strummingSlotDurationSeconds(-80, 8, false)).toBeNull();
    expect(strummingSlotDurationSeconds(Number.NaN, 8, false)).toBeNull();
    // songBpm clamps 500 -> 300.
    expect(strummingSlotDurationSeconds(500, 4, false)).toBeCloseTo(0.2, 6);
  });
});

describe("flattenStrummingPattern", () => {
  it("flattens multi-bar slots sequentially and marks beat 1 of every bar as a downbeat", () => {
    const pattern = normalizeStrummingPattern({
      part: "Verse",
      denominator: 4,
      bpm: 96,
      is_triplet: false,
      measures: [1, 202, 101, 202, 1, 101],
    })!;
    const slots = flattenStrummingPattern(pattern);

    expect(slots).toEqual([
      { index: 0, barIndex: 0, slotIndexInBar: 0, stroke: "down", isBarDownbeat: true },
      { index: 1, barIndex: 0, slotIndexInBar: 1, stroke: "rest", isBarDownbeat: false },
      { index: 2, barIndex: 0, slotIndexInBar: 2, stroke: "up", isBarDownbeat: false },
      { index: 3, barIndex: 0, slotIndexInBar: 3, stroke: "rest", isBarDownbeat: false },
      { index: 4, barIndex: 1, slotIndexInBar: 0, stroke: "down", isBarDownbeat: true },
      { index: 5, barIndex: 1, slotIndexInBar: 1, stroke: "up", isBarDownbeat: false },
    ]);
  });
});

describe("scheduleStrumStroke", () => {
  it("schedules low-to-high staggered plucks, body thump, and ascending noise sweep for downstrokes", () => {
    const context = new MockAudioContext();
    const destination = new MockNode();
    const noiseBuffer = context.createBuffer(1, 4096, 44_100);

    const scheduled = scheduleStrumStroke(context, destination, "down", 1.0, {
      isBarDownbeat: false,
      slotDuration: 0.4,
      noiseBuffer,
    });

    expect(scheduled).toBe(true);
    // 1 body oscillator + 6 staggered string oscillators.
    expect(context.oscillators).toHaveLength(7);
    const stringOscs = context.oscillators.slice(1);
    const startTimes = stringOscs.map((osc) => osc.startTime!);
    const freqs = stringOscs.map((osc) => paramValue(osc.frequency.events[0]));
    expect(freqs).toEqual([110, 147, 196, 247, 330, 440]);
    for (let i = 1; i < startTimes.length; i += 1) {
      expect(startTimes[i]).toBeGreaterThan(startTimes[i - 1]);
    }
    expect(startTimes[startTimes.length - 1] - startTimes[0]).toBeCloseTo(0.036, 5);

    const bandpass = context.filters.find((filter) => filter.type === "bandpass");
    expect(bandpass).toBeDefined();
    expect(paramValue(bandpass!.frequency.events[0])).toBe(900);
    expect(paramValue(bandpass!.frequency.events[1])).toBe(2400);
    expect(context.bufferSources).toHaveLength(1);
  });

  it("schedules shorter, brighter, reverse-staggered synthesis for plain upstrokes (code 101) and boosts accented upstrokes (code 103)", () => {
    const plainContext = new MockAudioContext();
    const accentedContext = new MockAudioContext();
    const destination = new MockNode();
    const plainNoiseBuffer = plainContext.createBuffer(1, 4096, 44_100);
    const accentedNoiseBuffer = accentedContext.createBuffer(1, 4096, 44_100);

    const hallelujahPattern = normalizeStrummingPattern({
      part: "Main",
      denominator: 6,
      bpm: 64,
      is_triplet: false,
      measures: [3, 202, 1, 103, 1, 101],
    })!;
    const flat = flattenStrummingPattern(hallelujahPattern);
    const slotFrom103 = flat[3];
    const slotFrom101 = flat[5];
    expect(slotFrom103.stroke).toBe("accented-up");
    expect(slotFrom101.stroke).toBe("up");

    expect(
      scheduleStrumStroke(plainContext, destination, slotFrom101.stroke, 2.0, {
        isBarDownbeat: false,
        slotDuration: 0.4,
        noiseBuffer: plainNoiseBuffer,
      }),
    ).toBe(true);
    expect(
      scheduleStrumStroke(accentedContext, destination, slotFrom103.stroke, 2.0, {
        isBarDownbeat: false,
        slotDuration: 0.4,
        noiseBuffer: accentedNoiseBuffer,
      }),
    ).toBe(true);

    expect(plainContext.oscillators).toHaveLength(5);
    expect(accentedContext.oscillators).toHaveLength(5);
    const stringOscs = plainContext.oscillators.slice(1);
    const startTimes = stringOscs.map((osc) => osc.startTime!);
    const freqs = stringOscs.map((osc) => paramValue(osc.frequency.events[0]));
    expect(freqs).toEqual([440, 330, 247, 196]);
    expect(startTimes[startTimes.length - 1] - startTimes[0]).toBeCloseTo(0.024, 5);

    const plainBandpass = plainContext.filters.find((filter) => filter.type === "bandpass");
    expect(plainBandpass).toBeDefined();
    expect(paramValue(plainBandpass!.frequency.events[0])).toBe(3400);
    expect(paramValue(plainBandpass!.frequency.events[1])).toBe(2100);

    const accentedBandpass = accentedContext.filters.find((filter) => filter.type === "bandpass");
    expect(accentedBandpass).toBeDefined();
    expect(paramValue(accentedBandpass!.frequency.events[0])).toBe(3800);
    expect(paramValue(accentedBandpass!.frequency.events[1])).toBe(2100);

    const plainBodyPeak = paramValue(plainContext.gains[0].gain.events[1])!;
    const accentedBodyPeak = paramValue(accentedContext.gains[0].gain.events[1])!;
    expect(accentedBodyPeak).toBeCloseTo(plainBodyPeak * 1.9, 5);
    const plainNoisePeak = paramValue(plainContext.gains[plainContext.gains.length - 1].gain.events[1])!;
    const accentedNoisePeak = paramValue(accentedContext.gains[accentedContext.gains.length - 1].gain.events[1])!;
    expect(accentedNoisePeak).toBeCloseTo(plainNoisePeak * 1.9, 5);
  });

  it("schedules silence for rests, pauses, and unknown stroke codes, and a percussive muted chuck for muted-down strokes", () => {
    const restContext = new MockAudioContext();
    const destination = new MockNode();
    const noiseBuffer = restContext.createBuffer(1, 4096, 44_100);

    expect(
      scheduleStrumStroke(restContext, destination, "rest", 1.0, {
        isBarDownbeat: true,
        slotDuration: 0.4,
        noiseBuffer,
      }),
    ).toBe(false);
    expect(
      scheduleStrumStroke(restContext, destination, "pause", 1.0, {
        isBarDownbeat: false,
        slotDuration: 0.4,
        noiseBuffer,
      }),
    ).toBe(false);
    expect(
      scheduleStrumStroke(restContext, destination, "unknown", 1.0, {
        isBarDownbeat: false,
        slotDuration: 0.4,
        noiseBuffer,
      }),
    ).toBe(false);
    expect(restContext.oscillators).toHaveLength(0);
    expect(restContext.bufferSources).toHaveLength(0);
    expect(restContext.gains).toHaveLength(0);

    const mutedContext = new MockAudioContext();
    const mutedBuffer = mutedContext.createBuffer(1, 4096, 44_100);
    expect(
      scheduleStrumStroke(mutedContext, destination, "muted-down", 1.0, {
        isBarDownbeat: false,
        slotDuration: 0.4,
        noiseBuffer: mutedBuffer,
      }),
    ).toBe(true);
    expect(mutedContext.oscillators).toHaveLength(1);
    expect(mutedContext.bufferSources).toHaveLength(1);
    expect(paramValue(mutedContext.gains[0].gain.events[1])).toBeCloseTo(0.24, 5);
    expect(paramValue(mutedContext.gains[1].gain.events[1])).toBeCloseTo(0.34, 5);
    const bandpass = mutedContext.filters.find((filter) => filter.type === "bandpass");
    expect(bandpass).toBeDefined();
    expect(paramValue(bandpass!.frequency.events[0])).toBe(2200);
    expect(paramValue(bandpass!.frequency.events[1])).toBe(1350);
  });

  it("accents accented-down strokes by 1.9x compared to standard downstrokes", () => {
    const standard = new MockAudioContext();
    const accented = new MockAudioContext();
    const destination = new MockNode();

    scheduleStrumStroke(standard, destination, "down", 1.0, {
      isBarDownbeat: false,
      slotDuration: 0.4,
      noiseBuffer: standard.createBuffer(1, 4096, 44_100),
    });
    scheduleStrumStroke(accented, destination, "accented-down", 1.0, {
      isBarDownbeat: false,
      slotDuration: 0.4,
      noiseBuffer: accented.createBuffer(1, 4096, 44_100),
    });

    expect(accented.oscillators).toHaveLength(7);
    const standardBodyPeak = paramValue(standard.gains[0].gain.events[1])!;
    const accentedBodyPeak = paramValue(accented.gains[0].gain.events[1])!;
    expect(accentedBodyPeak).toBeCloseTo(standardBodyPeak * 1.9, 5);
    const standardNoisePeak = paramValue(standard.gains[standard.gains.length - 1].gain.events[1])!;
    const accentedNoisePeak = paramValue(accented.gains[accented.gains.length - 1].gain.events[1])!;
    expect(accentedNoisePeak).toBeCloseTo(standardNoisePeak * 1.9, 5);
  });

  it("accents beat 1 slightly compared to non-downbeat slots", () => {
    const unaccented = new MockAudioContext();
    const accented = new MockAudioContext();
    const destination = new MockNode();

    scheduleStrumStroke(unaccented, destination, "down", 1.0, {
      isBarDownbeat: false,
      slotDuration: 0.4,
      noiseBuffer: unaccented.createBuffer(1, 4096, 44_100),
    });
    scheduleStrumStroke(accented, destination, "down", 1.0, {
      isBarDownbeat: true,
      slotDuration: 0.4,
      noiseBuffer: accented.createBuffer(1, 4096, 44_100),
    });

    const normalPeak = paramValue(unaccented.gains[0].gain.events[1])!;
    const accentPeak = paramValue(accented.gains[0].gain.events[1])!;
    expect(accentPeak).toBeCloseTo(normalPeak * 1.1, 5);
  });
});

describe("createStrummingPlaybackController", () => {
  const quarterPattern = normalizeStrummingPattern({
    part: "Chorus",
    denominator: 4,
    bpm: 120,
    is_triplet: false,
    measures: [1, 202, 101, 202],
  })!;

  const secondPattern = normalizeStrummingPattern({
    part: "Bridge",
    denominator: 8,
    bpm: 100,
    is_triplet: false,
    measures: [1, 101, 1, 101, 1, 101, 1, 101],
  })!;

  const zeroBpmPattern = normalizeStrummingPattern({
    part: "Free time",
    denominator: 4,
    bpm: 0,
    is_triplet: false,
    measures: [1, 202, 1, 101],
  })!;

  it("runs lookahead scheduling, loops slots, syncs visual highlights, and routes through compressor", () => {
    const context = new MockAudioContext({ state: "running" });
    const clock = createFakeClock(context);
    const states: StrummingPlaybackState[] = [];
    let playStarts = 0;

    const controller = createStrummingPlaybackController(
      (next) => states.push(next),
      {
        createAudioContext: () => context,
        onPlayStart: () => {
          playStarts += 1;
        },
        setIntervalFn: clock.setIntervalFn,
        clearIntervalFn: clock.clearIntervalFn,
        setTimeoutFn: clock.setTimeoutFn,
        clearTimeoutFn: clock.clearTimeoutFn,
      },
    );

    expect(controller.toggle(0, quarterPattern)).toBe(true);
    expect(playStarts).toBe(1);
    expect(controller.getState()).toEqual({ playingIndex: 0, activeSlotIndex: null });
    expect(context.compressors).toHaveLength(1);
    expect(context.gains[0].connections).toContain(context.compressors[0]);
    expect(context.compressors[0].connections).toContain(context.destination);

    // Slot 0 (downstroke) scheduled at t = 0.02s.
    expect(context.oscillators).toHaveLength(7);
    clock.advanceTo(20);
    expect(controller.getState()).toEqual({ playingIndex: 0, activeSlotIndex: 0 });

    // Slot 1 (rest) at t = 0.52s highlights visually without adding audio nodes.
    clock.advanceTo(530);
    expect(controller.getState()).toEqual({ playingIndex: 0, activeSlotIndex: 1 });
    expect(context.oscillators).toHaveLength(7);

    // Slot 2 (upstroke) at t = 1.02s schedules 5 oscillators and highlights slot 2.
    clock.advanceTo(1030);
    expect(controller.getState()).toEqual({ playingIndex: 0, activeSlotIndex: 2 });
    expect(context.oscillators).toHaveLength(12);

    // Slot 3 (rest) at t = 1.52s, then loops back to slot 0 (downstroke) at t = 2.02s.
    clock.advanceTo(1530);
    expect(controller.getState()).toEqual({ playingIndex: 0, activeSlotIndex: 3 });
    clock.advanceTo(2030);
    expect(controller.getState()).toEqual({ playingIndex: 0, activeSlotIndex: 0 });
    expect(context.oscillators).toHaveLength(19);

    // Stopping clears intervals, pending visual timers, highlight, and fades runGain.
    controller.stop();
    expect(controller.getState()).toEqual({ playingIndex: null, activeSlotIndex: null });
    expect(clock.activeIntervals()).toBe(0);
    expect(clock.pendingTimeouts()).toBe(0);
    const runGain = context.gains[1];
    expect(runGain.gain.events.some((event) => event.kind === "linear" && event.value === 0)).toBe(true);
    expect(states[states.length - 1]).toEqual({ playingIndex: null, activeSlotIndex: null });
  });

  it("enforces single playback across patterns and toggles off when clicking the active pattern", () => {
    const context = new MockAudioContext({ state: "running", withCompressor: false });
    const clock = createFakeClock(context);
    let playStarts = 0;

    const controller = createStrummingPlaybackController(() => undefined, {
      createAudioContext: () => context,
      onPlayStart: () => {
        playStarts += 1;
      },
      setIntervalFn: clock.setIntervalFn,
      clearIntervalFn: clock.clearIntervalFn,
      setTimeoutFn: clock.setTimeoutFn,
      clearTimeoutFn: clock.clearTimeoutFn,
    });

    expect(controller.toggle(0, quarterPattern)).toBe(true);
    expect(controller.getState().playingIndex).toBe(0);
    // Without createDynamicsCompressor, masterGain connects directly to destination.
    expect(context.gains[0].connections).toContain(context.destination);

    const firstRunGain = context.gains[1];
    expect(controller.toggle(1, secondPattern)).toBe(true);
    expect(playStarts).toBe(2);
    expect(controller.getState()).toEqual({ playingIndex: 1, activeSlotIndex: null });
    expect(firstRunGain.gain.events.some((event) => event.kind === "linear" && event.value === 0)).toBe(true);
    expect(clock.activeIntervals()).toBe(1);

    // Clicking the currently playing pattern stops it without firing onPlayStart.
    expect(controller.toggle(1, secondPattern)).toBe(false);
    expect(playStarts).toBe(2);
    expect(controller.getState()).toEqual({ playingIndex: null, activeSlotIndex: null });
    expect(clock.activeIntervals()).toBe(0);
  });

  it("refuses to play patterns with missing/zero bpm without creating an AudioContext", () => {
    let created = 0;
    let playStarts = 0;
    const controller = createStrummingPlaybackController(() => undefined, {
      createAudioContext: () => {
        created += 1;
        return new MockAudioContext();
      },
      onPlayStart: () => {
        playStarts += 1;
      },
    });

    expect(controller.toggle(0, zeroBpmPattern)).toBe(false);
    expect(created).toBe(0);
    expect(playStarts).toBe(0);
    expect(controller.getState()).toEqual({ playingIndex: null, activeSlotIndex: null });
  });

  it("cancels a pending suspended AudioContext resume if stopped before it resolves", async () => {
    const resumeGate = deferred<void>();
    const context = new MockAudioContext({
      state: "suspended",
      resumePromise: resumeGate.promise,
    });
    const clock = createFakeClock(context);

    const controller = createStrummingPlaybackController(() => undefined, {
      createAudioContext: () => context,
      setIntervalFn: clock.setIntervalFn,
      clearIntervalFn: clock.clearIntervalFn,
      setTimeoutFn: clock.setTimeoutFn,
      clearTimeoutFn: clock.clearTimeoutFn,
    });

    expect(controller.toggle(0, quarterPattern)).toBe(true);
    expect(context.resumeCalls).toBe(1);
    expect(clock.activeIntervals()).toBe(0);

    controller.stop();
    resumeGate.resolve();
    await flushMicrotasks();

    expect(controller.getState()).toEqual({ playingIndex: null, activeSlotIndex: null });
    expect(clock.activeIntervals()).toBe(0);
    expect(context.oscillators).toHaveLength(0);
  });

  it("closes the AudioContext and stops notifying listeners on dispose", () => {
    const context = new MockAudioContext({ state: "running" });
    const clock = createFakeClock(context);
    let notifications = 0;

    const controller = createStrummingPlaybackController(
      () => {
        notifications += 1;
      },
      {
        createAudioContext: () => context,
        setIntervalFn: clock.setIntervalFn,
        clearIntervalFn: clock.clearIntervalFn,
        setTimeoutFn: clock.setTimeoutFn,
        clearTimeoutFn: clock.clearTimeoutFn,
      },
    );

    controller.toggle(0, quarterPattern);
    const countBeforeDispose = notifications;

    controller.dispose();
    expect(context.closeCalls).toBe(1);
    expect(clock.activeIntervals()).toBe(0);
    expect(clock.pendingTimeouts()).toBe(0);

    controller.stop();
    expect(controller.toggle(0, quarterPattern)).toBe(false);
    expect(notifications).toBe(countBeforeDispose);
  });

  it("plays Seaside triplet-16 (65 bpm, 24 slots) as one 3.692s bar at 6 slots/beat", () => {
    const seasidePattern = normalizeStrummingPattern({
      part: "Basic Pattern",
      denominator: 16,
      bpm: 65,
      is_triplet: true,
      measures: [
        1, 202, 202, 202, 202, 101,
        1, 202, 101, 202, 1, 101,
        1, 202, 202, 202, 202, 101,
        1, 202, 101, 202, 1, 101,
      ],
    })!;
    const flat = flattenStrummingPattern(seasidePattern);
    expect(flat).toHaveLength(24);
    expect(flat.every((slot) => slot.barIndex === 0)).toBe(true);
    expect(flat.filter((slot) => slot.isBarDownbeat).map((slot) => slot.index)).toEqual([0]);

    const context = new MockAudioContext({ state: "running" });
    const clock = createFakeClock(context);
    const controller = createStrummingPlaybackController(() => undefined, {
      createAudioContext: () => context,
      setIntervalFn: clock.setIntervalFn,
      clearIntervalFn: clock.clearIntervalFn,
      setTimeoutFn: clock.setTimeoutFn,
      clearTimeoutFn: clock.clearTimeoutFn,
    });

    expect(controller.toggle(0, seasidePattern)).toBe(true);
    clock.advanceTo(20);
    expect(controller.getState()).toEqual({ playingIndex: 0, activeSlotIndex: 0 });

    // Slot 1 fires at 0.02 + 60/65/6 ≈ 0.1738s (174ms).
    clock.advanceTo(180);
    expect(controller.getState()).toEqual({ playingIndex: 0, activeSlotIndex: 1 });

    // Slot 23 fires at 0.02 + 23*(60/65/6) ≈ 3.5585s (3558ms).
    clock.advanceTo(3600);
    expect(controller.getState()).toEqual({ playingIndex: 0, activeSlotIndex: 23 });

    // Loop back to slot 0 at 0.02 + 24*(60/65/6) ≈ 3.7123s (3712ms).
    clock.advanceTo(3720);
    expect(controller.getState()).toEqual({ playingIndex: 0, activeSlotIndex: 0 });

    controller.dispose();
  });
});
