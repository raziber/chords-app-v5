package com.raziber.chordsapp.tuner

data class TunerFilterSettings(
    val noteChangeConfirmationFrames: Int,
    val signalLossConfirmationFrames: Int,
    val centsFollowRatio: Float,
)

object TunerFilter {
    val defaultSettings = TunerFilterSettings(
        noteChangeConfirmationFrames = 1,
        signalLossConfirmationFrames = 2,
        centsFollowRatio = 0.44f,
    )
}
