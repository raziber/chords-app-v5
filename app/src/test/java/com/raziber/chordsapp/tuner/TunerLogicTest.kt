package com.raziber.chordsapp.tuner

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.pow
import kotlin.math.sin
import kotlin.random.Random

class TunerLogicTest {

    @Test
    fun `note mapper maps concert A exactly`() {
        val reading = NoteMapper.map(440.0)
        assertNotNull(reading)

        assertEquals("A", reading!!.name)
        assertEquals(4, reading.octave)
        assertEquals(0f, reading.cents, 0.001f)
    }

    @Test
    fun `note mapper reports cents from nearest semitone`() {
        val tenCentsSharp = 440.0 * 2.0.pow(10.0 / 1200.0)
        val reading = NoteMapper.map(tenCentsSharp)
        assertNotNull(reading)

        assertEquals("A", reading!!.name)
        assertEquals(4, reading.octave)
        assertEquals(10f, reading.cents, 0.001f)
    }

    @Test
    fun `note mapper preserves fractional cents`() {
        val tenPointFiveCentsSharp = 440.0 * 2.0.pow(10.5 / 1200.0)
        val reading = NoteMapper.map(tenPointFiveCentsSharp)
        assertNotNull(reading)

        assertEquals(10.5f, reading!!.cents, 0.001f)
    }

    @Test
    fun `note mapper returns null for invalid frequencies`() {
        assertNull(NoteMapper.map(0.0))
        assertNull(NoteMapper.map(-440.0))
    }

    @Test
    fun `pitch detector finds an A4 sine wave`() {
        val sampleRate = 44100
        val bufferSize = 4096
        val audio = sineFrame(sampleRate, bufferSize, 440.0)

        val frequency = PitchDetector(sampleRate, bufferSize).detect(audio)

        assertEquals(440.0, frequency.toDouble(), 2.0)
    }

    @Test
    fun `pitch detector reports confidence for stable sine`() {
        val sampleRate = 48000
        val bufferSize = 2048
        val audio = sineFrame(sampleRate, bufferSize, 220.0)

        val candidate = PitchDetector(sampleRate, bufferSize)
            .detectCandidates(audio)
            .firstOrNull()

        assertNotNull(candidate)
        assertEquals(220.0, candidate!!.frequencyHz, 2.0)
        assertTrue(candidate.confidence > 0.9f)
        assertTrue(candidate.periodicityError < 0.1f)
    }

    @Test
    fun `default filter setting uses one euro tuner values`() {
        val default = TunerFilter.defaultSettings

        assertEquals(0.9, default.minCutoffHz, 0.001)
        assertEquals(0.004, default.beta, 0.001)
        assertEquals(3.0, default.derivativeCutoffHz, 0.001)
    }

    @Test
    fun `processor emits silence for empty frame`() {
        val processor = TunerProcessor(sampleRate = 48000, frameSize = 2048)

        val frame = processor.processFrame(FloatArray(2048), timestampMs = 0L)

        assertEquals(TunerState.Silence, frame.state)
        assertNull(frame.note)
        assertNull(frame.cents)
    }

    @Test
    fun `processor locks chromatic A4 from repeated sine frames`() {
        val sampleRate = 48000
        val frameSize = 2048
        val processor = TunerProcessor(sampleRate = sampleRate, frameSize = frameSize)
        val audio = sineFrame(sampleRate, frameSize, 440.0)

        var frame = TunerFrame.silence(0L)
        repeat(8) { index ->
            frame = processor.processFrame(audio, timestampMs = index * 12L)
        }

        assertTrue(frame.state == TunerState.Locked || frame.state == TunerState.InTune)
        assertEquals("A", frame.note)
        assertEquals(4, frame.octave)
        assertEquals(0f, frame.cents ?: Float.NaN, 1.5f)
        assertTrue(frame.confidence > 0.9f)
    }

    @Test
    fun `processor locks quiet A4 above loopback noise floor`() {
        val sampleRate = 48000
        val frameSize = 4096
        val processor = TunerProcessor(sampleRate = sampleRate, frameSize = frameSize)
        val audio = sineFrame(sampleRate, frameSize, 440.0, amplitude = 0.013)

        var frame = TunerFrame.silence(0L)
        repeat(8) { index ->
            frame = processor.processFrame(audio, timestampMs = index * 33L)
        }

        assertTrue(frame.state == TunerState.Locked || frame.state == TunerState.InTune)
        assertEquals("A", frame.note)
        assertEquals(4, frame.octave)
    }

    @Test
    fun `processor keeps A4 when weak third subharmonic is present`() {
        val sampleRate = 48000
        val frameSize = 4096
        val processor = TunerProcessor(sampleRate = sampleRate, frameSize = frameSize)
        val audio = mixedFrame(
            sampleRate = sampleRate,
            frameSize = frameSize,
            components = listOf(
                440.0 to 0.8,
                440.0 / 3.0 to 0.04,
            ),
        )

        var frame = TunerFrame.silence(0L)
        repeat(8) { index ->
            frame = processor.processFrame(audio, timestampMs = index * 33L)
        }

        assertTrue(frame.state == TunerState.Locked || frame.state == TunerState.InTune)
        assertEquals("A", frame.note)
        assertEquals(4, frame.octave)
        assertEquals(0f, frame.cents ?: Float.NaN, 2.0f)
    }

    @Test
    fun `processor holds A4 across continuous sliding capture frames`() {
        val sampleRate = 48000
        val frameSize = 4096
        val hopSize = 512
        val processor = TunerProcessor(sampleRate = sampleRate, frameSize = frameSize)
        val preprocessor = AudioPreprocessor(sampleRate)
        val stream = continuousSineStream(
            sampleRate = sampleRate,
            frequencyHz = 440.0,
            samples = frameSize + hopSize * 80,
        ).map { preprocessor.process(it) }.toFloatArray()
        val frames = mutableListOf<TunerFrame>()

        for (start in 0 until stream.size - frameSize step hopSize) {
            val audio = stream.copyOfRange(start, start + frameSize)
            frames += processor.processFrame(audio, timestampMs = start * 1000L / sampleRate)
        }

        val lockedFrames = frames.filter { it.note != null }
        assertTrue("expected locked A4 frames, got $frames", lockedFrames.size > 50)
        assertTrue(
            "expected only A4 locked frames, got ${lockedFrames.map { "${it.note}${it.octave}" }.distinct()}",
            lockedFrames.all { it.note == "A" && it.octave == 4 },
        )

        val maxAbsCents = lockedFrames
            .mapNotNull { it.cents }
            .maxOf { kotlin.math.abs(it) }
        assertTrue("expected steady cents, max abs cents was $maxAbsCents", maxAbsCents <= 2.0f)
    }

    @Test
    fun `processor stays acquiring for white noise`() {
        val sampleRate = 48000
        val frameSize = 2048
        val processor = TunerProcessor(sampleRate = sampleRate, frameSize = frameSize)
        val random = Random(17)
        val noise = FloatArray(frameSize) {
            (random.nextDouble(from = -0.08, until = 0.08)).toFloat()
        }

        var frame = TunerFrame.silence(0L)
        repeat(8) { index ->
            frame = processor.processFrame(noise, timestampMs = index * 12L)
        }

        assertEquals(TunerState.Acquiring, frame.state)
        assertNull(frame.note)
    }

    @Test
    fun `processor locks fundamental with strong second harmonic`() {
        val sampleRate = 48000
        val frameSize = 2048
        val processor = TunerProcessor(sampleRate = sampleRate, frameSize = frameSize)
        val audio = harmonicFrame(
            sampleRate = sampleRate,
            frameSize = frameSize,
            fundamentalHz = 110.0,
            harmonics = listOf(1 to 0.45, 2 to 0.9, 3 to 0.25),
        )

        var frame = TunerFrame.silence(0L)
        repeat(8) { index ->
            frame = processor.processFrame(audio, timestampMs = index * 12L)
        }

        assertTrue(frame.state == TunerState.Locked || frame.state == TunerState.InTune)
        assertEquals("A", frame.note)
        assertEquals(2, frame.octave)
        assertEquals(0f, frame.cents ?: Float.NaN, 2.0f)
    }

    @Test
    fun `tracker resists one-frame octave jumps but accepts sustained evidence`() {
        val tracker = ChromaticPitchTracker()
        var frame = TunerFrame.silence(0L)

        repeat(3) { index ->
            frame = tracker.update(
                candidates = listOf(candidate(110.0)),
                timestampMs = index * 12L,
            )
        }

        assertEquals("A", frame.note)
        assertEquals(2, frame.octave)

        frame = tracker.update(
            candidates = listOf(candidate(220.0)),
            timestampMs = 48L,
        )

        assertEquals("A", frame.note)
        assertEquals(2, frame.octave)

        repeat(6) { index ->
            frame = tracker.update(
                candidates = listOf(candidate(220.0)),
                timestampMs = 60L + index * 12L,
            )
        }

        assertEquals("A", frame.note)
        assertEquals(3, frame.octave)
    }

    @Test
    fun `tracker follows nearest note through boundary crossing`() {
        val tracker = ChromaticPitchTracker()
        var frame = TunerFrame.silence(0L)

        repeat(4) { index ->
            frame = tracker.update(
                candidates = listOf(candidate(440.0)),
                timestampMs = index * 33L,
            )
        }

        assertEquals("A", frame.note)
        assertEquals(4, frame.octave)

        frame = tracker.update(
            candidates = listOf(candidate(454.0)),
            timestampMs = 5 * 33L,
        )

        assertEquals("A\u266F", frame.note)
        assertEquals(4, frame.octave)
        assertTrue((frame.cents ?: 0f) < 0f)
    }

    @Test
    fun `tracker updates nearest note during smooth upward glide`() {
        val tracker = ChromaticPitchTracker()
        var frame = TunerFrame.silence(0L)

        repeat(4) { index ->
            frame = tracker.update(
                candidates = listOf(candidate(440.0)),
                timestampMs = index * 33L,
            )
        }

        assertEquals("A", frame.note)
        assertEquals(4, frame.octave)

        val glideCents = listOf(20.0, 40.0, 60.0, 80.0, 100.0)
        glideCents.forEachIndexed { index, cents ->
            frame = tracker.update(
                candidates = listOf(candidate(frequencyFromCents(440.0, cents))),
                timestampMs = (5 + index) * 33L,
            )
        }

        assertEquals("A\u266F", frame.note)
        assertEquals(4, frame.octave)
        assertEquals(0f, frame.rawCents ?: Float.NaN, 0.001f)
    }

    @Test
    fun `tracker exposes raw cents for low latency plot`() {
        val tracker = ChromaticPitchTracker()
        var frame = TunerFrame.silence(0L)

        repeat(4) { index ->
            frame = tracker.update(
                candidates = listOf(candidate(440.0)),
                timestampMs = index * 33L,
            )
        }

        frame = tracker.update(
            candidates = listOf(candidate(frequencyFromCents(440.0, 30.0))),
            timestampMs = 5 * 33L,
        )

        assertEquals("A", frame.note)
        assertEquals(30f, frame.rawCents ?: Float.NaN, 0.001f)
        assertTrue((frame.cents ?: 30f) < (frame.rawCents ?: 0f))
    }

    @Test
    fun `tracker holds locked note through short signal dropout`() {
        val tracker = ChromaticPitchTracker()
        var frame = TunerFrame.silence(0L)

        repeat(4) { index ->
            frame = tracker.update(
                candidates = listOf(candidate(440.0)),
                timestampMs = index * 33L,
            )
        }

        assertEquals("A", frame.note)
        assertEquals(4, frame.octave)

        frame = tracker.silence(timestampMs = 400L)

        assertEquals(TunerState.Unstable, frame.state)
        assertEquals("A", frame.note)
        assertEquals(4, frame.octave)
        assertEquals(0f, frame.cents ?: Float.NaN, 0.001f)
        assertEquals(0f, frame.rawCents ?: Float.NaN, 0.001f)
    }

    @Test
    fun `tracker clears locked note after sustained silence`() {
        val tracker = ChromaticPitchTracker()
        var frame = TunerFrame.silence(0L)

        repeat(4) { index ->
            frame = tracker.update(
                candidates = listOf(candidate(440.0)),
                timestampMs = index * 33L,
            )
        }

        assertEquals("A", frame.note)

        frame = tracker.silence(timestampMs = 1_500L)

        assertEquals(TunerState.Silence, frame.state)
        assertNull(frame.note)
        assertNull(frame.cents)
    }

    @Test
    fun `tracker prefers supported A4 over unsupported third subharmonic`() {
        val tracker = ChromaticPitchTracker()
        val candidates = listOf(
            candidate(
                frequencyHz = 440.0 / 3.0,
                confidence = 0.98f,
                periodicityError = 0.02f,
                spectralSupport = 0.04f,
            ),
            candidate(
                frequencyHz = 440.0,
                confidence = 0.84f,
                periodicityError = 0.16f,
                spectralSupport = 0.92f,
            ),
        )
        var frame = TunerFrame.silence(0L)

        repeat(4) { index ->
            frame = tracker.update(
                candidates = candidates,
                timestampMs = index * 33L,
            )
        }

        assertEquals("A", frame.note)
        assertEquals(4, frame.octave)
    }

    private fun candidate(
        frequencyHz: Double,
        confidence: Float = 0.95f,
        periodicityError: Float = 0.05f,
        spectralSupport: Float = 0f,
    ): PitchDetector.PitchCandidate =
        PitchDetector.PitchCandidate(
            frequencyHz = frequencyHz,
            confidence = confidence,
            periodicityError = periodicityError,
            spectralSupport = spectralSupport,
        )

    private fun sineFrame(
        sampleRate: Int,
        frameSize: Int,
        frequencyHz: Double,
        amplitude: Double = 0.8,
    ): FloatArray = FloatArray(frameSize) { i ->
        (amplitude * sin(2.0 * PI * frequencyHz * i / sampleRate)).toFloat()
    }

    private fun harmonicFrame(
        sampleRate: Int,
        frameSize: Int,
        fundamentalHz: Double,
        harmonics: List<Pair<Int, Double>>,
    ): FloatArray = FloatArray(frameSize) { i ->
        harmonics.sumOf { (multiple, amplitude) ->
            amplitude * sin(2.0 * PI * fundamentalHz * multiple * i / sampleRate)
        }.toFloat()
    }

    private fun mixedFrame(
        sampleRate: Int,
        frameSize: Int,
        components: List<Pair<Double, Double>>,
    ): FloatArray = FloatArray(frameSize) { i ->
        components.sumOf { (frequencyHz, amplitude) ->
            amplitude * sin(2.0 * PI * frequencyHz * i / sampleRate)
        }.toFloat()
    }

    private fun continuousSineStream(
        sampleRate: Int,
        frequencyHz: Double,
        samples: Int,
        amplitude: Double = 0.8,
    ): FloatArray = FloatArray(samples) { i ->
        (amplitude * sin(2.0 * PI * frequencyHz * i / sampleRate)).toFloat()
    }

    private fun frequencyFromCents(
        referenceHz: Double,
        cents: Double,
    ): Double = referenceHz * 2.0.pow(cents / 1200.0)
}
