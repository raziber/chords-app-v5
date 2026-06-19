package com.raziber.chordsapp.tuner

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Monophonic pitch detection using the YIN algorithm.
 *
 * Returns the fundamental frequency in Hz, or -1f when the buffer does not
 * contain a reliable pitch.
 */
class PitchDetector(
    private val sampleRate: Int,
    bufferSize: Int,
    private val threshold: Float = 0.10f,
) {
    private companion object {
        const val SUBHARMONIC_SUPPORT_FLOOR = 0.22f
        const val MULTIPLE_SUPPORT_FLOOR = 0.30f
        const val MAX_SUBHARMONIC_CONFIDENCE_GAP = 0.22f
        const val INTEGER_MULTIPLE_TOLERANCE = 0.04
    }

    private val halfSize = bufferSize / 2
    private val yinBuffer = FloatArray(halfSize)

    data class PitchCandidate(
        val frequencyHz: Double,
        val confidence: Float,
        val periodicityError: Float,
        val spectralSupport: Float = 0f,
    )

    fun detect(audio: FloatArray): Float {
        return detectCandidates(audio).firstOrNull()?.frequencyHz?.toFloat() ?: -1f
    }

    fun detectCandidates(
        audio: FloatArray,
        minFrequencyHz: Double = 55.0,
        maxFrequencyHz: Double = 1200.0,
        maxCandidates: Int = 5,
    ): List<PitchCandidate> {
        if (audio.size < halfSize * 2 || minFrequencyHz <= 0.0 || maxFrequencyHz <= minFrequencyHz) {
            return emptyList()
        }

        difference(audio)
        cumulativeMeanNormalizedDifference()

        val tauMin = ceil(sampleRate / maxFrequencyHz).toInt().coerceIn(2, halfSize - 2)
        val tauMax = floor(sampleRate / minFrequencyHz).toInt().coerceIn(tauMin + 1, halfSize - 2)
        val candidates = mutableListOf<PitchCandidate>()

        var tau = tauMin
        while (tau <= tauMax) {
            val current = yinBuffer[tau]
            val isLocalMinimum = current <= yinBuffer[tau - 1] && current < yinBuffer[tau + 1]
            if (isLocalMinimum && current < threshold * 2.5f) {
                var valleyTau = tau
                while (valleyTau + 1 <= tauMax && yinBuffer[valleyTau + 1] < yinBuffer[valleyTau]) {
                    valleyTau++
                }
                val betterTau = parabolicInterpolation(valleyTau)
                if (betterTau > 0f) {
                    val frequency = sampleRate / betterTau.toDouble()
                    if (frequency in minFrequencyHz..maxFrequencyHz) {
                        val error = yinBuffer[valleyTau].coerceIn(0f, 1f)
                        candidates += PitchCandidate(
                            frequencyHz = frequency,
                            confidence = (1f - error).coerceIn(0f, 1f),
                            periodicityError = error,
                            spectralSupport = spectralSupport(audio, frequency),
                        )
                    }
                }
                tau = valleyTau
            }
            tau++
        }

        if (candidates.isEmpty()) {
            val bestTau = (tauMin..tauMax).minByOrNull { yinBuffer[it] } ?: return emptyList()
            val bestError = yinBuffer[bestTau].coerceIn(0f, 1f)
            if (bestError < 0.35f) {
                val betterTau = parabolicInterpolation(bestTau)
                val frequency = sampleRate / betterTau.toDouble()
                if (betterTau > 0f && frequency in minFrequencyHz..maxFrequencyHz) {
                    candidates += PitchCandidate(
                        frequencyHz = frequency,
                        confidence = (1f - bestError).coerceIn(0f, 1f),
                        periodicityError = bestError,
                        spectralSupport = spectralSupport(audio, frequency),
                    )
                }
            }
        }

        val distinctCandidates = candidates.distinctBy { (it.frequencyHz * 10.0).toInt() }
        val correctedCandidates = suppressUnsupportedSubharmonics(distinctCandidates)
        val confidentCandidates = correctedCandidates.filter { it.periodicityError < threshold }
        val fallbackCandidates = correctedCandidates
            .filter { it.periodicityError >= threshold }
            .sortedWith(
                compareByDescending<PitchCandidate> { it.confidence }
                    .thenBy { it.periodicityError }
            )

        return (confidentCandidates + fallbackCandidates).take(maxCandidates)
    }

    private fun suppressUnsupportedSubharmonics(
        candidates: List<PitchCandidate>,
    ): List<PitchCandidate> {
        if (candidates.size < 2) return candidates

        return candidates.filterNot { candidate ->
            if (candidate.spectralSupport >= SUBHARMONIC_SUPPORT_FLOOR) {
                return@filterNot false
            }

            candidates.any { higher ->
                higher.frequencyHz > candidate.frequencyHz &&
                    higher.spectralSupport >= MULTIPLE_SUPPORT_FLOOR &&
                    higher.spectralSupport >= candidate.spectralSupport * 2.5f &&
                    higher.confidence >= candidate.confidence - MAX_SUBHARMONIC_CONFIDENCE_GAP &&
                    isThirdOrFourthMultiple(
                        higher.frequencyHz / candidate.frequencyHz,
                    )
            }
        }
    }

    private fun isThirdOrFourthMultiple(ratio: Double): Boolean {
        return (3..4).any { multiple ->
            abs(ratio - multiple) <= multiple * INTEGER_MULTIPLE_TOLERANCE
        }
    }

    private fun difference(audio: FloatArray) {
        for (tau in 0 until halfSize) {
            var sum = 0f
            for (i in 0 until halfSize) {
                val delta = audio[i] - audio[i + tau]
                sum += delta * delta
            }
            yinBuffer[tau] = sum
        }
    }

    private fun cumulativeMeanNormalizedDifference() {
        yinBuffer[0] = 1f
        var runningSum = 0f
        for (tau in 1 until halfSize) {
            runningSum += yinBuffer[tau]
            yinBuffer[tau] = if (runningSum == 0f) 1f else yinBuffer[tau] * tau / runningSum
        }
    }

    private fun absoluteThreshold(): Int {
        var tau = 2
        while (tau < halfSize) {
            if (yinBuffer[tau] < threshold) {
                while (tau + 1 < halfSize && yinBuffer[tau + 1] < yinBuffer[tau]) {
                    tau++
                }
                return tau
            }
            tau++
        }
        return -1
    }

    private fun parabolicInterpolation(tau: Int): Float {
        val x0 = if (tau < 1) tau else tau - 1
        val x2 = if (tau + 1 < halfSize) tau + 1 else tau
        if (x0 == tau) return if (yinBuffer[tau] <= yinBuffer[x2]) tau.toFloat() else x2.toFloat()
        if (x2 == tau) return if (yinBuffer[tau] <= yinBuffer[x0]) tau.toFloat() else x0.toFloat()

        val s0 = yinBuffer[x0]
        val s1 = yinBuffer[tau]
        val s2 = yinBuffer[x2]
        val denominator = 2f * (2f * s1 - s2 - s0)
        if (abs(denominator) < 1e-9f) return tau.toFloat()

        return tau + (s2 - s0) / denominator
    }

    private fun spectralSupport(
        audio: FloatArray,
        frequencyHz: Double,
    ): Float {
        if (frequencyHz <= 0.0 || audio.isEmpty()) return 0f

        val angularStep = 2.0 * PI * frequencyHz / sampleRate
        var sinSum = 0.0
        var cosSum = 0.0
        var energy = 0.0

        for (i in audio.indices) {
            val sample = audio[i].toDouble()
            val phase = angularStep * i
            sinSum += sample * sin(phase)
            cosSum += sample * cos(phase)
            energy += sample * sample
        }

        if (energy <= 1e-12) return 0f

        val magnitude = sqrt(sinSum * sinSum + cosSum * cosSum)
        val normalizer = sqrt(energy * audio.size / 2.0)
        return (magnitude / normalizer).coerceIn(0.0, 1.0).toFloat()
    }
}
