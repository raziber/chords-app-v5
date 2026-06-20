package com.raziber.chordsapp.ui.screen.song

import com.raziber.chordsapp.data.remote.ChordShapeDto
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Test

class ChordShapeDisplayTest {

    @Test
    fun `maps UG list capo to displayed barre`() {
        val shape = ChordShapeDto(
            frets = listOf(-1, 6, 5, 5, 7, -1),
            fret = 5,
            listCapos = listOf(
                buildJsonObject {
                    put("fret", 5)
                    put("startString", 2)
                    put("lastString", 3)
                    put("finger", 1)
                }
            ),
        )

        val display = shape.toChordShapeDisplay(minFretCount = 5)

        assertEquals(listOf(-1, 3, 1, 1, 2, -1), display.frets)
        assertEquals(5, display.baseFret)
        assertEquals(
            listOf(ChordShapeBarre(fret = 1, startString = 2, endString = 3)),
            display.barres,
        )
    }

    @Test
    fun `keeps display without barres when shape has no list capos`() {
        val shape = ChordShapeDto(
            frets = listOf(0, 1, 0, 2, 3, -1),
            fingers = listOf(0, 1, 0, 2, 3, 0),
            fret = 0,
        )

        val display = shape.toChordShapeDisplay(minFretCount = 5)

        assertEquals(listOf(-1, 3, 2, 0, 1, 0), display.frets)
        assertEquals(listOf(0, 3, 2, 0, 1, 0), display.fingers)
        assertEquals(emptyList<ChordShapeBarre>(), display.barres)
    }

    @Test
    fun `fills missing finger positions with zero`() {
        val shape = ChordShapeDto(
            frets = listOf(0, 1, 2, 3),
            fingers = listOf(0, 1),
        )

        val display = shape.toChordShapeDisplay(minFretCount = 5)

        assertEquals(listOf(0, 0, 1, 0), display.fingers)
    }
}
