package com.raziber.chordsapp.tuner

import kotlin.math.PI
import kotlin.math.exp

class AudioPreprocessor(
    sampleRate: Int,
    highPassCutoffHz: Double = 40.0,
    lowPassCutoffHz: Double = 3500.0,
) {
    private val highPassR = exp(-2.0 * PI * highPassCutoffHz / sampleRate).toFloat()
    private val lowPassAlpha = run {
        val dt = 1.0 / sampleRate
        val rc = 1.0 / (2.0 * PI * lowPassCutoffHz)
        (dt / (rc + dt)).toFloat()
    }

    private var previousInput = 0f
    private var previousHighPass = 0f
    private var previousLowPass = 0f

    fun process(sample: Float): Float {
        val highPassed = sample - previousInput + highPassR * previousHighPass
        previousInput = sample
        previousHighPass = highPassed

        val lowPassed = previousLowPass + lowPassAlpha * (highPassed - previousLowPass)
        previousLowPass = lowPassed
        return lowPassed
    }

    fun reset() {
        previousInput = 0f
        previousHighPass = 0f
        previousLowPass = 0f
    }
}
