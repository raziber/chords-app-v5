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
        assertEquals(0, reading.cents)
    }

    @Test
    fun `note mapper reports cents from nearest semitone`() {
        val tenCentsSharp = 440.0 * 2.0.pow(10.0 / 1200.0)
        val reading = NoteMapper.map(tenCentsSharp)
        assertNotNull(reading)

        assertEquals("A", reading!!.name)
        assertEquals(4, reading.octave)
        assertEquals(10, reading.cents)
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
}
