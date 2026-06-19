package com.raziber.chordsapp.tuner

import kotlin.math.PI
import kotlin.math.abs

data class TunerFilterSettings(
    val minCutoffHz: Double,
    val beta: Double,
    val derivativeCutoffHz: Double,
)

object TunerFilter {
    val defaultSettings = TunerFilterSettings(
        minCutoffHz = 0.9,
        beta = 0.004,
        derivativeCutoffHz = 3.0,
    )
}

class OneEuroFilter(
    private val settings: TunerFilterSettings = TunerFilter.defaultSettings,
) {
    private var previousTimestampMs: Long? = null
    private var previousValue: Float? = null
    private var previousDerivative: Float = 0f

    fun reset(value: Float? = null, timestampMs: Long? = null) {
        previousValue = value
        previousTimestampMs = timestampMs
        previousDerivative = 0f
    }

    fun filter(value: Float, timestampMs: Long): Float {
        val previous = previousValue
        val previousTimestamp = previousTimestampMs
        if (previous == null || previousTimestamp == null || timestampMs <= previousTimestamp) {
            previousValue = value
            previousTimestampMs = timestampMs
            previousDerivative = 0f
            return value
        }

        val dt = ((timestampMs - previousTimestamp) / 1000.0).coerceAtLeast(1e-3)
        val derivative = (value - previous) / dt.toFloat()
        val derivativeAlpha = alpha(settings.derivativeCutoffHz, dt)
        val derivativeHat = lowPass(
            current = derivative,
            previous = previousDerivative,
            alpha = derivativeAlpha,
        )
        val cutoff = settings.minCutoffHz + settings.beta * abs(derivativeHat)
        val filtered = lowPass(
            current = value,
            previous = previous,
            alpha = alpha(cutoff, dt),
        )

        previousValue = filtered
        previousTimestampMs = timestampMs
        previousDerivative = derivativeHat
        return filtered
    }

    private fun alpha(cutoffHz: Double, dtSeconds: Double): Float {
        val tau = 1.0 / (2.0 * PI * cutoffHz.coerceAtLeast(1e-6))
        return (1.0 / (1.0 + tau / dtSeconds)).toFloat()
    }

    private fun lowPass(
        current: Float,
        previous: Float,
        alpha: Float,
    ): Float = alpha * current + (1f - alpha) * previous
}
