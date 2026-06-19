package com.raziber.chordsapp.tuner

import android.media.MediaRecorder
import android.util.Log
import com.raziber.chordsapp.BuildConfig
import java.util.Locale

object TunerDebugLog {
    private const val TAG = "TunerDebug"
    private const val FRAME_LOG_INTERVAL_MS = 33L

    private var lastFrameLogMs = 0L
    private var captureSummary = "capture=unknown"

    fun captureStarted(
        audioSource: Int,
        sampleRate: Int,
        frameSize: Int,
        hopSize: Int,
        recordBufferBytes: Int,
    ) {
        if (!BuildConfig.DEBUG) return

        captureSummary = "capture=${audioSourceName(audioSource)}/$sampleRate/${frameSize}f/${hopSize}h"
        log(
            "capture source=${audioSourceName(audioSource)} sr=$sampleRate " +
                "frame=$frameSize hop=$hopSize recordBufferBytes=$recordBufferBytes"
        )
    }

    fun captureFailed() {
        if (!BuildConfig.DEBUG) return

        log("capture failed: no AudioRecord configuration initialized")
    }

    fun frame(
        sampleRate: Int,
        rms: Float,
        candidates: List<PitchDetector.PitchCandidate>,
        output: TunerFrame,
    ) {
        if (!BuildConfig.DEBUG || output.timestampMs - lastFrameLogMs < FRAME_LOG_INTERVAL_MS) return

        lastFrameLogMs = output.timestampMs
        log(
            "frame $captureSummary sr=$sampleRate rms=${rms.fmt(4)} " +
                "state=${output.state} out=${output.outputSummary()} " +
                "candidates=${candidates.summary()}"
        )
    }

    fun silence(
        sampleRate: Int,
        rms: Float,
        output: TunerFrame,
    ) {
        if (!BuildConfig.DEBUG || output.timestampMs - lastFrameLogMs < FRAME_LOG_INTERVAL_MS) return

        lastFrameLogMs = output.timestampMs
        log(
            "frame $captureSummary sr=$sampleRate rms=${rms.fmt(4)} " +
                "state=${output.state} out=${output.outputSummary()} candidates=[]"
        )
    }

    private fun List<PitchDetector.PitchCandidate>.summary(): String {
        if (isEmpty()) return "[]"

        return take(5).joinToString(
            separator = "; ",
            prefix = "[",
            postfix = "]",
        ) { candidate ->
            "${candidate.frequencyHz.fmt(1)}Hz" +
                "/c=${candidate.confidence.fmt(2)}" +
                "/e=${candidate.periodicityError.fmt(3)}" +
                "/s=${candidate.spectralSupport.fmt(2)}"
        }
    }

    private fun TunerFrame.outputSummary(): String {
        val noteText = if (note != null && octave != null) "$note$octave" else "-"
        val frequencyText = frequencyHz?.let { "${it.fmt(1)}Hz" } ?: "-"
        val centsText = cents?.let { "${it.signedFmt(1)}c" } ?: "-"
        val rawCentsText = rawCents?.let { "${it.signedFmt(1)}c" } ?: "-"
        return "$noteText/$frequencyText/smoothed=$centsText/raw=$rawCentsText/conf=${confidence.fmt(2)}"
    }

    private fun audioSourceName(audioSource: Int): String = when (audioSource) {
        MediaRecorder.AudioSource.UNPROCESSED -> "UNPROCESSED"
        MediaRecorder.AudioSource.MIC -> "MIC"
        else -> audioSource.toString()
    }

    private fun Float.fmt(digits: Int): String =
        String.format(Locale.US, "%.${digits}f", this)

    private fun Double.fmt(digits: Int): String =
        String.format(Locale.US, "%.${digits}f", this)

    private fun Float.signedFmt(digits: Int): String =
        String.format(Locale.US, "%+.${digits}f", this)

    private fun log(message: String) {
        try {
            Log.d(TAG, message)
        } catch (_: RuntimeException) {
            // Local JVM unit tests use android.jar stubs where Log is not implemented.
        }
    }
}
