# Chromatic Tuner Implementation Plan

## Product Decision

Build this as a chromatic tuner only. Do not add guitar, ukulele, string, or tuning profiles.

The tuner should answer one question:

> What is the strongest stable musical fundamental right now, and how far is it from the nearest chromatic note?

This keeps alternate tunings natural. If a guitar string is tuned to C, DADGAD, open G, Nashville tuning, ukulele-like intervals, or anything else, the tuner should simply report the nearest chromatic note and cents offset.

## Current State

The app already has:

- Native Kotlin `AudioRecord` capture.
- Mono PCM16 input at `44100 Hz`.
- Fixed `4096` sample analysis buffer.
- RMS silence gate.
- YIN pitch detection.
- Chromatic frequency to note/cents mapping using A4 = 440 Hz.
- Simple post-detection display filtering:
  - note gate: `1`
  - dropout gate: `2`
  - cents follow ratio: `0.44`
- Continuous fractional cents for the needle and plot.
- Permanent cents-over-time plot centered on `0`.

This is a reasonable MVP, but it is still a single-candidate tuner with no confidence score, octave correction, preprocessing, or state machine.

## Target Architecture

```text
AudioRecord
-> PCM conversion
-> ring buffer
-> frame preprocessing
-> broad chromatic pitch candidate extraction
-> confidence + octave/harmonic correction
-> chromatic pitch tracker
-> cents calculation
-> display filter
-> UI state
```

The UI should never receive raw audio. It should receive compact tuner state:

```kotlin
data class TunerFrame(
    val frequencyHz: Double?,
    val note: String?,
    val octave: Int?,
    val cents: Float?,
    val confidence: Float,
    val state: TunerState,
    val timestampMs: Long,
)
```

Suggested states:

```kotlin
enum class TunerState {
    Silence,
    Acquiring,
    Locked,
    InTune,
    Unstable,
}
```

## Phase 1: Improve Audio Capture

Keep Kotlin `AudioRecord` for now. Move to Oboe/C++ only if Kotlin capture or DSP becomes too slow or glitchy.

Changes:

- Prefer `MediaRecorder.AudioSource.UNPROCESSED` when available.
- Fall back to `MediaRecorder.AudioSource.MIC`.
- Prefer `48000 Hz` capture when supported.
- Fall back to `44100 Hz`.
- Replace one blocking `4096` sample read loop with a ring buffer and overlapped analysis frames.

Suggested frame settings:

```text
sample rate: 48000 Hz preferred
analysis frame: 2048 samples
hop size: 512 samples
emit UI state: 30-60 Hz
```

Why:

- `4096` samples improves low-frequency certainty but adds latency.
- Overlap gives stable frequent updates without requiring tiny analysis windows.
- Low E needs several periods, so latency cannot be zero, but a `2048` frame at `48 kHz` is a good default.

## Phase 2: Add Deterministic Preprocessing

Do not smooth the raw audio for UI smoothness. Only clean obvious input problems before pitch detection.

Pipeline:

```text
PCM16 -> Float mono
-> DC removal
-> gentle high-pass around 35-50 Hz
-> optional low-pass around 2-4 kHz
-> RMS/noise gate
-> pitch detection
```

Avoid:

- noise suppression
- speech enhancement
- echo cancellation
- automatic gain control if we can avoid it
- voice communication audio source

## Phase 3: Upgrade Pitch Detector Output

Keep YIN as the first serious detector. It is a good fit for monophonic instruments and better than FFT peak picking for this use.

But change the detector API from:

```kotlin
fun detect(audio: FloatArray): Float
```

to something like:

```kotlin
data class PitchCandidate(
    val frequencyHz: Double,
    val confidence: Float,
    val periodicityError: Float,
)

fun detectCandidates(frame: FloatArray): List<PitchCandidate>
```

The first implementation can still return one candidate, but the API should support multiple candidates because harmonic/octave correction needs alternatives.

Chromatic search range:

```text
default min: 55 Hz
default max: 1200 Hz
```

This covers most guitar, ukulele, and general instrument tuning use without asking the user to choose a profile.

## Phase 4: Harmonic And Octave Correction

Even in chromatic mode, we should correct obvious octave mistakes.

For each candidate `f`, evaluate:

```text
f / 2
f
2f
```

Only keep values inside the chromatic tuner range.

Score each option with:

```text
score =
  detector confidence
  * continuity score vs previous locked pitch
  * harmonic plausibility
  * musical range plausibility
```

Important rule:

Do not force a value toward guitar or ukulele strings. This is still chromatic. The continuity score should only prevent one-frame octave jumps, not lock to a string.

Example:

```text
previous stable pitch: 110 Hz
new candidate: 220 Hz
candidate confidence: good

If 110 Hz remains plausible, prefer 110 Hz over sudden 220 Hz unless the evidence stays strong for several frames.
```

## Phase 5: Add A Chromatic Tracker

Replace the current ad hoc note/dropout gates with an explicit tracker.

Tracker inputs:

- candidate frequency
- confidence
- RMS
- previous locked frequency
- previous note
- time since last stable frame

Tracker outputs:

- state
- stable frequency
- nearest chromatic note
- cents
- confidence

State behavior:

```text
Silence:
  RMS below threshold.

Acquiring:
  Sound exists but pitch is not stable enough.

Locked:
  Pitch is stable enough to trust.

InTune:
  Locked and abs(cents) is inside the in-tune threshold for long enough.

Unstable:
  Sound exists, but candidate is jumping or confidence is low.
```

Suggested first thresholds:

```text
lock frames: 2-3
lost frames: 2-5
minimum confidence: 0.7-0.8
in tune: +/- 5 cents
good visual region: +/- 10 cents
```

The current tuned values can seed this:

```text
note change confirmation: 1 frame
dropout confirmation: 2 frames
display follow ratio: 0.44
```

## Phase 6: Replace Simple Display Filter

Current display smoothing:

```text
smoothed += (raw - smoothed) * 0.44
```

This is simple and usable, but it has a fixed jitter/lag tradeoff.

Replace it with a confidence-aware One Euro filter or a small critically damped spring filter.

Preferred:

```text
One Euro filter on cents
```

Behavior:

- stable small movement: more smoothing
- fast movement: less smoothing
- low confidence: hold/fade instead of chasing garbage

Suggested starting values:

```text
minCutoff: 4-8 Hz
beta: 0.04-0.12
dCutoff: 8-12 Hz
```

Keep the permanent plot after filtering, because it shows what the user sees.

## Phase 7: UI Contract

The UI should stay minimal:

- big note name
- needle
- good region
- cents-over-time plot centered on `0`
- no explanatory "Listening" text in the normal tuner screen

When no stable pitch exists:

- show the single dash in the note area
- fade or hide needle
- leave plot gaps

When confidence is low:

- dim or freeze the needle briefly
- do not jump labels wildly

## Phase 8: Validation

Add repeatable test signals before tuning more by feel.

Synthetic tests:

- pure sine
- sine with harmonics
- missing fundamental
- strong second harmonic
- white/pink noise
- clipping
- attack transient
- frequency glide

Real tests:

- acoustic guitar
- electric guitar
- ukulele
- hard and soft plucks
- alternate guitar tunings
- background room noise

Metrics:

```text
locked jitter: under 1-2 cents RMS
settling after pluck: under 150 ms
octave error rate: low
UI frame drops: none
CPU/battery: stable for long sessions
```

## Recommended Implementation Order

1. Add `TunerFrame` and `TunerState`.
2. Keep existing UI, but make it render from `TunerFrame`.
3. Add confidence output to YIN.
4. Add chromatic tracker state machine.
5. Add octave/harmonic correction.
6. Move capture to `UNPROCESSED` with fallback.
7. Add ring buffer and overlapped frames.
8. Add preprocessing filters.
9. Replace fixed smoothing with One Euro filtering.
10. Build synthetic and recorded validation tests.

## Non-Goals

- No guitar profile.
- No ukulele profile.
- No user string selection.
- No automatic instrument selection.
- No string-specific range locking.
- No FFT peak-picking as the primary detector.

The tuner remains chromatic throughout.
