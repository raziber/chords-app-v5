package com.raziber.chordsapp.tuner

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import kotlin.concurrent.thread
import kotlin.math.sqrt

class TunerEngine(
    private val listener: (NoteMapper.Reading?) -> Unit,
) {
    companion object {
        private const val SAMPLE_RATE = 44100
        private const val BUFFER_SIZE = 4096
        private const val SILENCE_RMS = 0.01f
    }

    @Volatile
    private var running = false
    private var worker: Thread? = null
    private var record: AudioRecord? = null

    private val detector = PitchDetector(SAMPLE_RATE, BUFFER_SIZE)

    fun start() {
        if (running) return
        running = true
        worker = thread(name = "tuner-audio") { loop() }
    }

    fun stop() {
        running = false
        record?.let {
            try {
                it.stop()
            } catch (_: IllegalStateException) {
            }
        }
        worker?.join(500)
        worker = null
        record?.release()
        record = null
    }

    @SuppressLint("MissingPermission")
    private fun loop() {
        val minBufferSize = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        )
        val recordBufferBytes = maxOf(minBufferSize, BUFFER_SIZE * 2)

        val audioRecord = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            recordBufferBytes,
        )
        if (audioRecord.state != AudioRecord.STATE_INITIALIZED) {
            audioRecord.release()
            listener(null)
            return
        }

        record = audioRecord
        audioRecord.startRecording()

        val shorts = ShortArray(BUFFER_SIZE)
        val floats = FloatArray(BUFFER_SIZE)

        while (running) {
            val read = audioRecord.read(shorts, 0, BUFFER_SIZE)
            if (read <= 0) continue

            var sumSq = 0f
            for (i in 0 until read) {
                val sample = shorts[i] / 32768f
                floats[i] = sample
                sumSq += sample * sample
            }
            for (i in read until BUFFER_SIZE) {
                floats[i] = 0f
            }

            val rms = sqrt(sumSq / read)
            if (rms < SILENCE_RMS) {
                listener(null)
                continue
            }

            val frequency = detector.detect(floats)
            listener(if (frequency <= 0f) null else NoteMapper.map(frequency.toDouble()))
        }
    }
}
