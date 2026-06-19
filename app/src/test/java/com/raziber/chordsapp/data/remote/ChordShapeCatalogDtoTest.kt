package com.raziber.chordsapp.data.remote

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ChordShapeCatalogDtoTest {

    @Test
    fun `maps chord shapes to standard guitar catalog rows`() {
        val song = ParsedSongDto(
            id = "9b8a5f1a-5498-4c48-950d-12a893f0f568",
            title = "Wonderwall",
            artist = "Oasis",
            tuning = null,
            sections = emptyList(),
            sourceUrl = "https://tabs.ultimate-guitar.com/tab/oasis/wonderwall-chords-39144",
            chordShapes = mapOf(
                "Em7" to listOf(
                    ChordShapeDto(
                        id = "shape-1",
                        frets = listOf(0, 2, 2, 0, 3, 3),
                        fingers = listOf(0, 1, 2, 0, 3, 4),
                        fret = 0,
                        type = "open",
                        noteIndex = 4,
                        notes = listOf(40, 47, 52, 55, 59, 64),
                        baseDisplayNote = "E",
                    )
                )
            ),
        )

        val rows = song.toChordShapeCatalogRows()

        assertEquals(1, rows.size)
        val row = rows.single()
        assertEquals("Em7", row.chordName)
        assertEquals("em7", row.normalizedChordName)
        assertEquals("guitar", row.instrument)
        assertEquals("Standard", row.tuning)
        assertEquals("standard", row.tuningKey)
        assertEquals("treble_to_bass", row.stringOrder)
        assertEquals("0,2,2,0,3,3|0,1,2,0,3,4|0|open|4|40,47,52,55,59,64", row.shapeKey)
        assertEquals("shape-1", row.sourceShapeId)
        assertEquals(song.id, row.sourceSongId)
        assertEquals(song.sourceUrl, row.sourceUrl)
    }

    @Test
    fun `omits non uuid parsed ids because edge responses use UG tab ids`() {
        val song = ParsedSongDto(
            id = "39144",
            title = "Wonderwall",
            artist = "Oasis",
            tuning = "D Standard",
            sections = emptyList(),
            sourceUrl = "https://tabs.ultimate-guitar.com/tab/oasis/wonderwall-chords-39144",
            chordShapes = mapOf(
                " G / F# " to listOf(ChordShapeDto(frets = listOf(2, -1, 0, 0, 3, 3)))
            ),
        )

        val row = song.toChordShapeCatalogRows().single()

        assertEquals("G / F#", row.chordName)
        assertEquals("g/f#", row.normalizedChordName)
        assertEquals("D Standard", row.tuning)
        assertEquals("d standard", row.tuningKey)
        assertNull(row.sourceSongId)
    }

    @Test
    fun `infers ukulele and bass instruments from source urls`() {
        val shape = mapOf("C" to listOf(ChordShapeDto(frets = listOf(0, 0, 0, 3))))

        val ukulele = ParsedSongDto(
            title = "Song",
            artist = "Artist",
            sections = emptyList(),
            sourceUrl = "https://tabs.ultimate-guitar.com/tab/a/song-ukulele-123",
            chordShapes = shape,
        ).toChordShapeCatalogRows().single()

        val bass = ParsedSongDto(
            title = "Song",
            artist = "Artist",
            sections = emptyList(),
            sourceUrl = "https://tabs.ultimate-guitar.com/tab/a/song-bass-456",
            chordShapes = shape,
        ).toChordShapeCatalogRows().single()

        assertEquals("ukulele", ukulele.instrument)
        assertEquals("bass", bass.instrument)
    }

    @Test
    fun `deduplicates identical shapes within one song`() {
        val song = ParsedSongDto(
            title = "Song",
            artist = "Artist",
            sections = emptyList(),
            sourceUrl = "https://tabs.ultimate-guitar.com/tab/a/song-chords-1",
            chordShapes = mapOf(
                "C" to listOf(
                    ChordShapeDto(frets = listOf(-1, 3, 2, 0, 1, 0)),
                    ChordShapeDto(frets = listOf(-1, 3, 2, 0, 1, 0)),
                )
            ),
        )

        assertEquals(1, song.toChordShapeCatalogRows().size)
    }
}
