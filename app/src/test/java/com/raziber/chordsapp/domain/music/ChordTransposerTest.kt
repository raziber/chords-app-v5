package com.raziber.chordsapp.domain.music

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChordTransposerTest {

    @Test
    fun `transposes the root note and keeps chord quality`() {
        assertEquals("F#m7", ChordTransposer.transposeChord("Em7", 2))
        assertEquals("Dadd9", ChordTransposer.transposeChord("Cadd9", 2))
        assertEquals("Cm7b5", ChordTransposer.transposeChord("Bm7b5", 1))
    }

    @Test
    fun `transposes slash bass notes independently`() {
        assertEquals("A/G#", ChordTransposer.transposeChord("G/F#", 2))
        assertEquals("Db/F", ChordTransposer.transposeChord("Bb/D", 3, NoteSpelling.FLATS))
    }

    @Test
    fun `leaves non chord tokens unchanged`() {
        assertEquals("N.C.", ChordTransposer.transposeChord("N.C.", 4))
        assertEquals("", ChordTransposer.transposeChord("", 4))
    }

    @Test
    fun `keeps flat spelling when requested`() {
        assertEquals("Bbmaj7", ChordTransposer.transposeChord("Abmaj7", 2, NoteSpelling.FLATS))
        assertEquals("Gb", ChordTransposer.transposeChord("F", 1, NoteSpelling.FLATS))
    }

    @Test
    fun `formats chord tags and strips markup`() {
        val line = "     [ch]G[/ch]                [ch]D/F#[/ch]"

        assertEquals("     A                E/G#", ChordTransposer.formatChordTagLine(line, 2))
    }

    @Test
    fun `detects chord tags case insensitively`() {
        assertTrue(ChordTransposer.hasChordTags("[CH]Am[/CH]"))
        assertFalse(ChordTransposer.hasChordTags("Am D G"))
    }

    @Test
    fun `transposes displayed key using song key spelling`() {
        assertEquals("G#m", ChordTransposer.transposeKey("F#m", 2))
        assertEquals("Bb", ChordTransposer.transposeKey("C", -2))
        assertEquals("D", ChordTransposer.transposeKey("C", 2))
    }
}
