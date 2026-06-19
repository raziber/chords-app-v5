package com.raziber.chordsapp.tuner

data class TunerFrame(
    val frequencyHz: Double?,
    val note: String?,
    val octave: Int?,
    val cents: Float?,
    val rawCents: Float?,
    val confidence: Float,
    val state: TunerState,
    val timestampMs: Long,
) {
    companion object {
        fun silence(timestampMs: Long): TunerFrame = TunerFrame(
            frequencyHz = null,
            note = null,
            octave = null,
            cents = null,
            rawCents = null,
            confidence = 0f,
            state = TunerState.Silence,
            timestampMs = timestampMs,
        )
    }
}

enum class TunerState {
    Silence,
    Acquiring,
    Locked,
    InTune,
    Unstable,
}
