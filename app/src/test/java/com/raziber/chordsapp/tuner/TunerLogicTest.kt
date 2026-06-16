package com.raziber.chordsapp.tuner

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.math.PI
import kotlin.math.pow
import kotlin.math.sin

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
        val audio = FloatArray(bufferSize) { i ->
            sin(2.0 * PI * 440.0 * i / sampleRate).toFloat()
        }

        val frequency = PitchDetector(sampleRate, bufferSize).detect(audio)

        assertEquals(440.0, frequency.toDouble(), 2.0)
    }

    @Test
    fun `default filter setting matches tuned values`() {
        val default = TunerFilter.defaultSettings

        assertEquals(1, default.noteChangeConfirmationFrames)
        assertEquals(2, default.signalLossConfirmationFrames)
        assertEquals(0.44f, default.centsFollowRatio, 0.001f)
    }
}
