package com.raziber.chordsapp.tuner

import kotlin.math.ln
import kotlin.math.roundToInt

/**
 * Converts a frequency in Hz to the nearest chromatic note using A4 = 440 Hz.
 */
object NoteMapper {

    private const val A4 = 440.0
    private const val A4_MIDI = 69

    private val names = arrayOf(
        "C", "C\u266F", "D", "D\u266F", "E", "F",
        "F\u266F", "G", "G\u266F", "A", "A\u266F", "B"
    )

    data class Reading(
        val name: String,
        val octave: Int,
        val cents: Int,
        val frequency: Double,
    )

    fun map(frequency: Double): Reading? {
        if (frequency <= 0.0) return null

        val midiReal = 12.0 * (ln(frequency / A4) / ln(2.0)) + A4_MIDI
        val midi = midiReal.roundToInt()
        val cents = ((midiReal - midi) * 100.0).roundToInt()
        val name = names[(midi % 12 + 12) % 12]
        val octave = midi / 12 - 1

        return Reading(
            name = name,
            octave = octave,
            cents = cents,
            frequency = frequency,
        )
    }
}
