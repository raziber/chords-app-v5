package com.raziber.chordsapp.tuner

import kotlin.math.abs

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
    private val halfSize = bufferSize / 2
    private val yinBuffer = FloatArray(halfSize)

    fun detect(audio: FloatArray): Float {
        difference(audio)
        cumulativeMeanNormalizedDifference()
        val tau = absoluteThreshold()
        if (tau == -1) return -1f

        val betterTau = parabolicInterpolation(tau)
        if (betterTau <= 0f) return -1f

        return sampleRate / betterTau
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
}
