package com.raziber.chordsapp.tuner

import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File
import java.util.Locale
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

class TunerPipelineLatencyTest {

    @Test
    fun `clean changing wav has bounded tuner pipeline latency`() {
        val outputDir = File("build/tmp/tuner-latency").apply { mkdirs() }
        val wavFile = outputDir.resolve("clean-a4-to-asharp-glide.wav")
        val csvFile = outputDir.resolve("clean-a4-to-asharp-glide.csv")
        val reportFile = outputDir.resolve("clean-a4-to-asharp-glide-report.txt")

        val fixture = generateA4ToASharpGlide()
        writePcm16Wav(wavFile, fixture.sampleRate, fixture.samples)

        val wav = readPcm16Wav(wavFile)
        val analysisFrames = runTunerPipeline(wav.samples, wav.sampleRate)
        val frames = emitLikeTunerEngine(analysisFrames)
        writeFrameCsv(csvFile, frames, fixture)

        val raw25DelayMs = delayToAbsoluteCents(
            frames = frames,
            targetAbsoluteCents = 25f,
            expectedCrossingMs = fixture.expectedCrossingMs(25f),
            useRawCents = true,
        )
        val smoothed25DelayMs = delayToAbsoluteCents(
            frames = frames,
            targetAbsoluteCents = 25f,
            expectedCrossingMs = fixture.expectedCrossingMs(25f),
            useRawCents = false,
        )
        val noteSwitchDelayMs = delayToNote(
            frames = frames,
            note = "A\u266F",
            octave = 4,
            expectedSwitchMs = fixture.expectedCrossingMs(50f),
        )

        val report = """
            wav=${wavFile.absolutePath}
            csv=${csvFile.absolutePath}
            frameSize=$FRAME_SIZE
            hopSize=$HOP_SIZE
            uiEmitIntervalMs=$UI_EMIT_INTERVAL_MS
            sampleRate=${fixture.sampleRate}
            analysisFrames=${analysisFrames.size}
            emittedFrames=${frames.size}
            glideStartMs=${fixture.glideStartMs}
            glideEndMs=${fixture.glideEndMs}
            expected25cMs=${fixture.expectedCrossingMs(25f)}
            expectedNearestNoteSwitchMs=${fixture.expectedCrossingMs(50f)}
            raw25DelayMs=$raw25DelayMs
            smoothed25DelayMs=$smoothed25DelayMs
            noteSwitchDelayMs=$noteSwitchDelayMs
        """.trimIndent()
        reportFile.writeText(report)
        println(report)

        assertTrue("raw plot delay was ${raw25DelayMs}ms; see ${csvFile.absolutePath}", raw25DelayMs <= 140L)
        assertTrue(
            "smoothed needle delay was ${smoothed25DelayMs}ms; see ${csvFile.absolutePath}",
            smoothed25DelayMs <= 260L,
        )
        assertTrue(
            "nearest-note switch delay was ${noteSwitchDelayMs}ms; see ${csvFile.absolutePath}",
            noteSwitchDelayMs <= 180L,
        )
    }

    private fun runTunerPipeline(
        samples: FloatArray,
        sampleRate: Int,
    ): List<TimedFrame> {
        val preprocessor = AudioPreprocessor(sampleRate)
        val processor = TunerProcessor(sampleRate = sampleRate, frameSize = FRAME_SIZE)
        val filtered = FloatArray(samples.size)
        for (i in samples.indices) {
            filtered[i] = preprocessor.process(samples[i])
        }

        val frames = mutableListOf<TimedFrame>()
        var end = FRAME_SIZE
        while (end <= filtered.size) {
            val frameAudio = filtered.copyOfRange(end - FRAME_SIZE, end)
            val timestampMs = end * 1000L / sampleRate
            frames += TimedFrame(
                timestampMs = timestampMs,
                frame = processor.processFrame(frameAudio, timestampMs),
            )
            end += HOP_SIZE
        }
        return frames
    }

    private fun emitLikeTunerEngine(frames: List<TimedFrame>): List<TimedFrame> {
        val emitted = mutableListOf<TimedFrame>()
        var lastEmitMs = 0L
        var lastState: TunerState? = null
        frames.forEach { timed ->
            val shouldEmit = timed.timestampMs - lastEmitMs >= UI_EMIT_INTERVAL_MS ||
                timed.frame.state != lastState
            if (shouldEmit) {
                emitted += timed
                lastEmitMs = timed.timestampMs
                lastState = timed.frame.state
            }
        }
        return emitted
    }

    private fun delayToAbsoluteCents(
        frames: List<TimedFrame>,
        targetAbsoluteCents: Float,
        expectedCrossingMs: Long,
        useRawCents: Boolean,
    ): Long {
        val first = frames.firstOrNull { timed ->
            timed.timestampMs >= expectedCrossingMs &&
                (timed.frame.absoluteCents(useRawCents) ?: Float.NEGATIVE_INFINITY) >= targetAbsoluteCents
        }
        assertNotNull("No frame crossed $targetAbsoluteCents cents", first)
        return first!!.timestampMs - expectedCrossingMs
    }

    private fun delayToNote(
        frames: List<TimedFrame>,
        note: String,
        octave: Int,
        expectedSwitchMs: Long,
    ): Long {
        val first = frames.firstOrNull { timed ->
            timed.timestampMs >= expectedSwitchMs &&
                timed.frame.note == note &&
                timed.frame.octave == octave
        }
        assertNotNull("No frame switched to $note$octave", first)
        return first!!.timestampMs - expectedSwitchMs
    }

    private fun writeFrameCsv(
        file: File,
        frames: List<TimedFrame>,
        fixture: AudioFixture,
    ) {
        val lines = buildList {
            add("timestampMs,state,note,frequencyHz,rawCents,smoothedCents,rawAbsoluteCents,smoothedAbsoluteCents,expectedAbsoluteCents,confidence")
            frames.forEach { timed ->
                val frame = timed.frame
                add(
                    listOf(
                        timed.timestampMs.toString(),
                        frame.state.name,
                        "${frame.note ?: ""}${frame.octave ?: ""}",
                        frame.frequencyHz?.fmt(3).orEmpty(),
                        frame.rawCents?.fmt(3).orEmpty(),
                        frame.cents?.fmt(3).orEmpty(),
                        frame.absoluteCents(useRawCents = true)?.fmt(3).orEmpty(),
                        frame.absoluteCents(useRawCents = false)?.fmt(3).orEmpty(),
                        fixture.expectedAbsoluteCentsAt(timed.timestampMs).fmt(3),
                        frame.confidence.fmt(3),
                    ).joinToString(",")
                )
            }
        }
        file.writeText(lines.joinToString(separator = "\n"))
    }

    private fun generateA4ToASharpGlide(): AudioFixture {
        val sampleRate = 48_000
        val totalMs = 1_800L
        val glideStartMs = 500L
        val glideEndMs = 1_100L
        val totalSamples = (sampleRate * totalMs / 1000L).toInt()
        val samples = FloatArray(totalSamples)
        var phase = 0.0

        for (i in samples.indices) {
            val timeMs = i * 1000.0 / sampleRate
            val cents = when {
                timeMs < glideStartMs -> 0.0
                timeMs > glideEndMs -> 100.0
                else -> (timeMs - glideStartMs) / (glideEndMs - glideStartMs) * 100.0
            }
            val frequency = A4_HZ * 2.0.pow(cents / 1200.0)
            samples[i] = (0.72 * sin(phase)).toFloat()
            phase += 2.0 * PI * frequency / sampleRate
        }

        return AudioFixture(
            sampleRate = sampleRate,
            samples = samples,
            glideStartMs = glideStartMs,
            glideEndMs = glideEndMs,
        )
    }

    private fun writePcm16Wav(
        file: File,
        sampleRate: Int,
        samples: FloatArray,
    ) {
        val pcmBytes = ByteArrayOutputStream()
        DataOutputStream(pcmBytes).use { pcm ->
            samples.forEach { sample ->
                pcm.writeShortLe((sample.coerceIn(-1f, 1f) * Short.MAX_VALUE).roundToInt())
            }
        }
        val data = pcmBytes.toByteArray()

        DataOutputStream(file.outputStream().buffered()).use { out ->
            out.writeAscii("RIFF")
            out.writeIntLe(36 + data.size)
            out.writeAscii("WAVE")
            out.writeAscii("fmt ")
            out.writeIntLe(16)
            out.writeShortLe(1)
            out.writeShortLe(1)
            out.writeIntLe(sampleRate)
            out.writeIntLe(sampleRate * 2)
            out.writeShortLe(2)
            out.writeShortLe(16)
            out.writeAscii("data")
            out.writeIntLe(data.size)
            out.write(data)
        }
    }

    private fun readPcm16Wav(file: File): PcmWav {
        val bytes = file.readBytes()
        require(bytes.copyOfRange(0, 4).toString(Charsets.US_ASCII) == "RIFF")
        require(bytes.copyOfRange(8, 12).toString(Charsets.US_ASCII) == "WAVE")
        val sampleRate = bytes.readIntLe(24)
        var offset = 12
        var dataOffset = -1
        var dataSize = 0
        while (offset + 8 <= bytes.size) {
            val chunkId = bytes.copyOfRange(offset, offset + 4).toString(Charsets.US_ASCII)
            val chunkSize = bytes.readIntLe(offset + 4)
            if (chunkId == "data") {
                dataOffset = offset + 8
                dataSize = chunkSize
                break
            }
            offset += 8 + chunkSize
        }
        require(dataOffset >= 0) { "WAV file has no data chunk" }

        val samples = FloatArray(dataSize / 2)
        for (i in samples.indices) {
            samples[i] = bytes.readShortLe(dataOffset + i * 2) / 32768f
        }
        return PcmWav(sampleRate = sampleRate, samples = samples)
    }

    private fun TunerFrame.absoluteCents(useRawCents: Boolean): Float? {
        val midi = midiFor(note, octave) ?: return null
        val noteCents = (midi - A4_MIDI) * 100f
        val offset = if (useRawCents) rawCents else cents
        return offset?.let { noteCents + it }
    }

    private fun midiFor(note: String?, octave: Int?): Int? {
        if (note == null || octave == null) return null
        val noteIndex = NOTE_NAMES.indexOf(note)
        if (noteIndex < 0) return null
        return (octave + 1) * 12 + noteIndex
    }

    private fun DataOutputStream.writeAscii(value: String) {
        write(value.toByteArray(Charsets.US_ASCII))
    }

    private fun DataOutputStream.writeIntLe(value: Int) {
        write(value and 0xFF)
        write(value ushr 8 and 0xFF)
        write(value ushr 16 and 0xFF)
        write(value ushr 24 and 0xFF)
    }

    private fun DataOutputStream.writeShortLe(value: Int) {
        write(value and 0xFF)
        write(value ushr 8 and 0xFF)
    }

    private fun ByteArray.readIntLe(offset: Int): Int =
        (this[offset].toInt() and 0xFF) or
            (this[offset + 1].toInt() and 0xFF shl 8) or
            (this[offset + 2].toInt() and 0xFF shl 16) or
            (this[offset + 3].toInt() and 0xFF shl 24)

    private fun ByteArray.readShortLe(offset: Int): Short =
        ((this[offset].toInt() and 0xFF) or
            (this[offset + 1].toInt() shl 8)).toShort()

    private fun Float.fmt(digits: Int): String =
        String.format(Locale.US, "%.${digits}f", this)

    private fun Double.fmt(digits: Int): String =
        String.format(Locale.US, "%.${digits}f", this)

    private data class TimedFrame(
        val timestampMs: Long,
        val frame: TunerFrame,
    )

    private data class PcmWav(
        val sampleRate: Int,
        val samples: FloatArray,
    )

    private data class AudioFixture(
        val sampleRate: Int,
        val samples: FloatArray,
        val glideStartMs: Long,
        val glideEndMs: Long,
    ) {
        fun expectedCrossingMs(absoluteCents: Float): Long {
            val glideDurationMs = glideEndMs - glideStartMs
            return glideStartMs + (glideDurationMs * (absoluteCents / 100f)).roundToInt()
        }

        fun expectedAbsoluteCentsAt(timestampMs: Long): Double = when {
            timestampMs <= glideStartMs -> 0.0
            timestampMs >= glideEndMs -> 100.0
            else -> (timestampMs - glideStartMs).toDouble() / (glideEndMs - glideStartMs) * 100.0
        }
    }

    private companion object {
        const val FRAME_SIZE = 4096
        const val HOP_SIZE = 512
        const val UI_EMIT_INTERVAL_MS = 33L
        const val A4_HZ = 440.0
        const val A4_MIDI = 69
        val NOTE_NAMES = listOf(
            "C", "C\u266F", "D", "D\u266F", "E", "F",
            "F\u266F", "G", "G\u266F", "A", "A\u266F", "B",
        )
    }
}
