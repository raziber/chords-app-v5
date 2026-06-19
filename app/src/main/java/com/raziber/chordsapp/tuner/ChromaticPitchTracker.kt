package com.raziber.chordsapp.tuner

import kotlin.math.abs
import kotlin.math.ln

data class TunerTrackerSettings(
    val minFrequencyHz: Double = 55.0,
    val maxFrequencyHz: Double = 1200.0,
    val silenceRms: Float = 0.004f,
    val minimumConfidence: Float = 0.74f,
    val lockFrames: Int = 3,
    val stableCents: Float = 35f,
    val switchCents: Float = 80f,
    val inTuneCents: Float = 5f,
    val inTuneFrames: Int = 3,
    val signalHoldMs: Long = 900L,
)

class TunerProcessor(
    private val sampleRate: Int,
    frameSize: Int,
    private val settings: TunerTrackerSettings = TunerTrackerSettings(),
    filterSettings: TunerFilterSettings = TunerFilter.defaultSettings,
) {
    private val detector = PitchDetector(sampleRate, frameSize)
    private val tracker = ChromaticPitchTracker(settings, filterSettings)

    fun processFrame(frame: FloatArray, timestampMs: Long): TunerFrame {
        val rms = frame.rms()
        if (rms < settings.silenceRms) {
            val output = tracker.silence(timestampMs)
            TunerDebugLog.silence(
                sampleRate = sampleRate,
                rms = rms,
                output = output,
            )
            return output
        }

        val candidates = detector.detectCandidates(
            audio = frame,
            minFrequencyHz = settings.minFrequencyHz,
            maxFrequencyHz = settings.maxFrequencyHz,
        )
        val output = tracker.update(
            candidates = candidates,
            timestampMs = timestampMs,
        )
        TunerDebugLog.frame(
            sampleRate = sampleRate,
            rms = rms,
            candidates = candidates,
            output = output,
        )
        return output
    }
}

class ChromaticPitchTracker(
    private val settings: TunerTrackerSettings = TunerTrackerSettings(),
    filterSettings: TunerFilterSettings = TunerFilter.defaultSettings,
) {
    private val centsFilter = OneEuroFilter(filterSettings)

    private var lockedFrequencyHz: Double? = null
    private var lockedNoteMidi: Int? = null
    private var lastFrame: TunerFrame? = null
    private var pendingFrequencyHz: Double? = null
    private var pendingNoteKey: String? = null
    private var pendingFrames = 0
    private var inTuneFrames = 0
    private var lastReliableTimestampMs: Long? = null
    private var octaveChallengeFrequencyHz: Double? = null
    private var octaveChallengeFrames = 0

    fun silence(timestampMs: Long): TunerFrame {
        pendingFrequencyHz = null
        pendingNoteKey = null
        pendingFrames = 0
        inTuneFrames = 0
        octaveChallengeFrequencyHz = null
        octaveChallengeFrames = 0

        if (shouldHoldSignal(timestampMs)) {
            return freeze(
                state = TunerState.Unstable,
                confidence = ((lastFrame?.confidence ?: 0f) * 0.45f).coerceIn(0f, 1f),
                timestampMs = timestampMs,
            )
        }

        lockedFrequencyHz = null
        lockedNoteMidi = null
        lastReliableTimestampMs = null
        centsFilter.reset()
        val frame = TunerFrame.silence(timestampMs)
        lastFrame = frame
        return frame
    }

    fun update(
        candidates: List<PitchDetector.PitchCandidate>,
        timestampMs: Long,
    ): TunerFrame {
        updateOctaveChallenge(candidates)
        val corrected = chooseCorrectedCandidate(candidates)
        if (corrected == null || corrected.confidence < settings.minimumConfidence) {
            return lowConfidence(timestampMs)
        }

        val nearestMidi = NoteMapper.midiForFrequency(corrected.frequencyHz)
            ?: return lowConfidence(timestampMs)
        val reading = NoteMapper.mapToMidi(corrected.frequencyHz, nearestMidi)
            ?: return lowConfidence(timestampMs)
        val noteKey = noteKey(reading)
        val locked = lockedFrequencyHz

        if (locked == null) {
            return acquire(corrected, reading, nearestMidi, noteKey, timestampMs)
        }

        val distanceFromLock = abs(centsBetween(corrected.frequencyHz, locked))
        return if (distanceFromLock <= settings.switchCents) {
            pendingFrequencyHz = null
            pendingNoteKey = null
            pendingFrames = 0
            lockedFrequencyHz = corrected.frequencyHz
            if (lockedNoteMidi != nearestMidi) {
                lockedNoteMidi = nearestMidi
                inTuneFrames = 0
                centsFilter.reset(reading.cents, timestampMs)
            }
            locked(corrected, reading, timestampMs)
        } else {
            considerSwitch(corrected, reading, nearestMidi, noteKey, timestampMs)
        }
    }

    private fun acquire(
        corrected: CorrectedCandidate,
        reading: NoteMapper.Reading,
        noteMidi: Int,
        noteKey: String,
        timestampMs: Long,
    ): TunerFrame {
        updatePending(corrected.frequencyHz, noteKey)
        if (pendingFrames < settings.lockFrames) {
            return remember(
                TunerFrame(
                    frequencyHz = null,
                    note = null,
                    octave = null,
                    cents = null,
                    rawCents = null,
                    confidence = corrected.confidence,
                    state = TunerState.Acquiring,
                    timestampMs = timestampMs,
                )
            )
        }

        lockedFrequencyHz = corrected.frequencyHz
        lockedNoteMidi = noteMidi
        centsFilter.reset(reading.cents, timestampMs)
        return locked(corrected, reading, timestampMs)
    }

    private fun considerSwitch(
        corrected: CorrectedCandidate,
        reading: NoteMapper.Reading,
        noteMidi: Int,
        noteKey: String,
        timestampMs: Long,
    ): TunerFrame {
        updatePending(corrected.frequencyHz, noteKey)
        if (pendingFrames >= settings.lockFrames) {
            lockedFrequencyHz = corrected.frequencyHz
            lockedNoteMidi = noteMidi
            centsFilter.reset(reading.cents, timestampMs)
            return locked(corrected, reading, timestampMs)
        }

        return freeze(
            state = TunerState.Unstable,
            confidence = corrected.confidence * 0.65f,
            timestampMs = timestampMs,
        )
    }

    private fun locked(
        corrected: CorrectedCandidate,
        reading: NoteMapper.Reading,
        timestampMs: Long,
    ): TunerFrame {
        lastReliableTimestampMs = timestampMs
        val displayCents = centsFilter.filter(reading.cents, timestampMs).coerceIn(-50f, 50f)
        if (abs(displayCents) <= settings.inTuneCents) {
            inTuneFrames += 1
        } else {
            inTuneFrames = 0
        }

        val state = if (inTuneFrames >= settings.inTuneFrames) {
            TunerState.InTune
        } else {
            TunerState.Locked
        }

        return remember(
            TunerFrame(
                frequencyHz = corrected.frequencyHz,
                note = reading.name,
                octave = reading.octave,
                cents = displayCents,
                rawCents = reading.cents.coerceIn(-50f, 50f),
                confidence = corrected.confidence,
                state = state,
                timestampMs = timestampMs,
            )
        )
    }

    private fun lowConfidence(timestampMs: Long): TunerFrame {
        pendingFrequencyHz = null
        pendingNoteKey = null
        pendingFrames = 0
        inTuneFrames = 0
        octaveChallengeFrequencyHz = null
        octaveChallengeFrames = 0

        if (shouldHoldSignal(timestampMs)) {
            return freeze(
                state = TunerState.Unstable,
                confidence = ((lastFrame?.confidence ?: 0f) * 0.5f).coerceIn(0f, 1f),
                timestampMs = timestampMs,
            )
        }

        lockedFrequencyHz = null
        lockedNoteMidi = null
        lastReliableTimestampMs = null
        centsFilter.reset()
        return remember(
            TunerFrame(
                frequencyHz = null,
                note = null,
                octave = null,
                cents = null,
                rawCents = null,
                confidence = 0f,
                state = TunerState.Acquiring,
                timestampMs = timestampMs,
            )
        )
    }

    private fun freeze(
        state: TunerState,
        confidence: Float,
        timestampMs: Long,
    ): TunerFrame {
        val previous = lastFrame
        if (previous?.frequencyHz == null || previous.cents == null) {
            return remember(
                TunerFrame(
                    frequencyHz = null,
                    note = null,
                    octave = null,
                    cents = null,
                    rawCents = null,
                    confidence = confidence.coerceIn(0f, 1f),
                    state = state,
                    timestampMs = timestampMs,
                )
            )
        }

        return remember(
            previous.copy(
                confidence = confidence.coerceIn(0f, 1f),
                state = state,
                timestampMs = timestampMs,
            )
        )
    }

    private fun updatePending(
        frequencyHz: Double,
        noteKey: String,
    ) {
        val pending = pendingFrequencyHz
        val isSamePending = pending != null &&
            noteKey == pendingNoteKey &&
            abs(centsBetween(frequencyHz, pending)) <= settings.stableCents

        if (isSamePending) {
            pendingFrequencyHz = frequencyHz
            pendingFrames += 1
        } else {
            pendingFrequencyHz = frequencyHz
            pendingNoteKey = noteKey
            pendingFrames = 1
        }
    }

    private fun chooseCorrectedCandidate(
        candidates: List<PitchDetector.PitchCandidate>,
    ): CorrectedCandidate? {
        if (candidates.isEmpty()) return null

        val locked = lockedFrequencyHz
        val octaveSwitchReady = octaveChallengeFrames >= settings.lockFrames
        return candidates
            .asSequence()
            .flatMap { candidate ->
                sequenceOf(
                    candidate.frequencyHz / 2.0 to 0.96,
                    candidate.frequencyHz to 1.0,
                    candidate.frequencyHz * 2.0 to 0.72,
                ).filter { (frequency, _) ->
                    frequency in settings.minFrequencyHz..settings.maxFrequencyHz
                }.map { (frequency, harmonicScore) ->
                    val isConfirmedOctaveSwitch = (
                        octaveSwitchReady &&
                        locked != null &&
                        isSamePitch(frequency, candidate.frequencyHz) &&
                        isSamePitch(candidate.frequencyHz, octaveChallengeFrequencyHz)
                    )
                    val continuityScore = when {
                        isConfirmedOctaveSwitch -> 1.35
                        locked != null -> scoreContinuity(frequency, locked)
                        else -> 1.0
                    }
                    val rangeScore = scoreRange(frequency)
                    val spectralScore = scoreSpectralSupport(frequency, candidate)
                    CorrectedCandidate(
                        frequencyHz = frequency,
                        confidence = candidate.confidence,
                        periodicityError = candidate.periodicityError,
                        score = candidate.confidence *
                            harmonicScore *
                            continuityScore *
                            rangeScore *
                            spectralScore,
                    )
                }
            }
            .maxByOrNull { it.score }
    }

    private fun updateOctaveChallenge(candidates: List<PitchDetector.PitchCandidate>) {
        val locked = lockedFrequencyHz
        val bestRaw = candidates.firstOrNull()
        if (locked == null || bestRaw == null || bestRaw.confidence < settings.minimumConfidence + 0.08f) {
            octaveChallengeFrequencyHz = null
            octaveChallengeFrames = 0
            return
        }

        val octaveDistance = abs(abs(centsBetween(bestRaw.frequencyHz, locked)) - 1200.0)
        if (octaveDistance > 90.0) {
            octaveChallengeFrequencyHz = null
            octaveChallengeFrames = 0
            return
        }

        val previousChallenge = octaveChallengeFrequencyHz
        if (isSamePitch(bestRaw.frequencyHz, previousChallenge)) {
            octaveChallengeFrequencyHz = bestRaw.frequencyHz
            octaveChallengeFrames += 1
        } else {
            octaveChallengeFrequencyHz = bestRaw.frequencyHz
            octaveChallengeFrames = 1
        }
    }

    private fun scoreContinuity(
        frequencyHz: Double,
        previousFrequencyHz: Double,
    ): Double {
        val cents = abs(centsBetween(frequencyHz, previousFrequencyHz))
        return when {
            cents <= 35.0 -> 1.35
            cents <= 80.0 -> 1.1
            cents <= 200.0 -> 0.82
            cents <= 700.0 -> 0.55
            else -> 0.35
        }
    }

    private fun scoreSpectralSupport(
        frequencyHz: Double,
        candidate: PitchDetector.PitchCandidate,
    ): Double {
        val support = candidate.spectralSupport
        if (support <= 0f) {
            return 1.0
        }

        if (!isSamePitch(frequencyHz, candidate.frequencyHz)) {
            return if (support < 0.18f) 0.70 else 1.0
        }

        return when {
            support >= 0.70f -> 1.12
            support >= 0.35f -> 1.0
            support >= 0.18f -> 0.88
            else -> 0.70
        }
    }

    private fun scoreRange(frequencyHz: Double): Double = when {
        frequencyHz in 70.0..700.0 -> 1.0
        frequencyHz in settings.minFrequencyHz..settings.maxFrequencyHz -> 0.88
        else -> 0.0
    }

    private fun shouldHoldSignal(timestampMs: Long): Boolean {
        val lastReliable = lastReliableTimestampMs ?: return false
        return lockedFrequencyHz != null &&
            lastFrame?.frequencyHz != null &&
            timestampMs - lastReliable <= settings.signalHoldMs
    }

    private fun remember(frame: TunerFrame): TunerFrame {
        lastFrame = frame
        return frame
    }

    private fun noteKey(reading: NoteMapper.Reading): String = "${reading.name}${reading.octave}"

    private data class CorrectedCandidate(
        val frequencyHz: Double,
        val confidence: Float,
        val periodicityError: Float,
        val score: Double,
    )
}

private fun FloatArray.rms(): Float {
    if (isEmpty()) return 0f
    var sumSq = 0.0
    for (sample in this) {
        sumSq += sample * sample
    }
    return kotlin.math.sqrt(sumSq / size).toFloat()
}

private fun centsBetween(
    frequencyHz: Double,
    referenceHz: Double,
): Double = 1200.0 * (ln(frequencyHz / referenceHz) / ln(2.0))

private fun isSamePitch(
    frequencyHz: Double,
    referenceHz: Double?,
    toleranceCents: Double = 35.0,
): Boolean = referenceHz != null && abs(centsBetween(frequencyHz, referenceHz)) <= toleranceCents
