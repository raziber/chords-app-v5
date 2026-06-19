package com.raziber.chordsapp.tuner

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Process
import android.os.SystemClock
import kotlin.concurrent.thread

class TunerEngine(
    private val listener: (TunerFrame) -> Unit,
) {
    companion object {
        private val AUDIO_SOURCES = intArrayOf(
            MediaRecorder.AudioSource.UNPROCESSED,
            MediaRecorder.AudioSource.MIC,
        )
        private val SAMPLE_RATES = intArrayOf(48_000, 44_100)
        private const val FRAME_SIZE = 4096
        private const val HOP_SIZE = 512
        private const val UI_EMIT_INTERVAL_MS = 33L
    }

    @Volatile
    private var running = false
    private var worker: Thread? = null
    private var record: AudioRecord? = null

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
        Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)

        val capture = createAudioRecord()
        if (capture == null) {
            TunerDebugLog.captureFailed()
            listener(TunerFrame.silence(SystemClock.elapsedRealtime()))
            return
        }

        val audioRecord = capture.audioRecord
        record = audioRecord

        val processor = TunerProcessor(
            sampleRate = capture.sampleRate,
            frameSize = FRAME_SIZE,
        )
        val preprocessor = AudioPreprocessor(capture.sampleRate)

        val readBuffer = ShortArray(HOP_SIZE)
        val ringBuffer = FloatArray(FRAME_SIZE)
        val frame = FloatArray(FRAME_SIZE)
        var ringWriteIndex = 0
        var totalSamples = 0L
        var samplesSinceAnalysis = 0
        var lastEmitMs = 0L
        var lastState: TunerState? = null

        try {
            audioRecord.startRecording()
            while (running) {
                val read = audioRecord.read(readBuffer, 0, readBuffer.size)
                if (read <= 0) continue

                for (i in 0 until read) {
                    val sample = readBuffer[i] / 32768f
                    ringBuffer[ringWriteIndex] = preprocessor.process(sample)
                    ringWriteIndex = (ringWriteIndex + 1) % FRAME_SIZE
                    totalSamples += 1
                    samplesSinceAnalysis += 1

                    if (totalSamples >= FRAME_SIZE && samplesSinceAnalysis >= HOP_SIZE) {
                        copyLatestFrame(ringBuffer, ringWriteIndex, frame)
                        samplesSinceAnalysis = 0

                        val now = SystemClock.elapsedRealtime()
                        val tunerFrame = processor.processFrame(frame, now)
                        val shouldEmit = now - lastEmitMs >= UI_EMIT_INTERVAL_MS ||
                            tunerFrame.state != lastState
                        if (shouldEmit) {
                            listener(tunerFrame)
                            lastEmitMs = now
                            lastState = tunerFrame.state
                        }
                    }
                }
            }
        } finally {
            try {
                audioRecord.stop()
            } catch (_: IllegalStateException) {
            }
            audioRecord.release()
            if (record === audioRecord) {
                record = null
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun createAudioRecord(): CaptureConfig? {
        for (audioSource in AUDIO_SOURCES) {
            for (sampleRate in SAMPLE_RATES) {
                val minBufferSize = AudioRecord.getMinBufferSize(
                    sampleRate,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                )
                if (minBufferSize <= 0) continue

                val recordBufferBytes = maxOf(minBufferSize, FRAME_SIZE * 2 * 4)
                val audioRecord = try {
                    AudioRecord(
                        audioSource,
                        sampleRate,
                        AudioFormat.CHANNEL_IN_MONO,
                        AudioFormat.ENCODING_PCM_16BIT,
                        recordBufferBytes,
                    )
                } catch (_: IllegalArgumentException) {
                    continue
                }
                if (audioRecord.state == AudioRecord.STATE_INITIALIZED) {
                    TunerDebugLog.captureStarted(
                        audioSource = audioSource,
                        sampleRate = sampleRate,
                        frameSize = FRAME_SIZE,
                        hopSize = HOP_SIZE,
                        recordBufferBytes = recordBufferBytes,
                    )
                    return CaptureConfig(
                        audioRecord = audioRecord,
                        sampleRate = sampleRate,
                    )
                }
                audioRecord.release()
            }
        }
        return null
    }

    private fun copyLatestFrame(
        ringBuffer: FloatArray,
        writeIndex: Int,
        frame: FloatArray,
    ) {
        val firstChunk = ringBuffer.size - writeIndex
        ringBuffer.copyInto(
            destination = frame,
            destinationOffset = 0,
            startIndex = writeIndex,
            endIndex = ringBuffer.size,
        )
        ringBuffer.copyInto(
            destination = frame,
            destinationOffset = firstChunk,
            startIndex = 0,
            endIndex = writeIndex,
        )
    }

    private data class CaptureConfig(
        val audioRecord: AudioRecord,
        val sampleRate: Int,
    )
}
