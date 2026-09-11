package com.raziber.chordsapp.ui.components

import org.junit.Assert.assertEquals
import org.junit.Test

class ArtworkInitialsTest {

    @Test
    fun `uses the first two artist-name initials`() {
        assertEquals("EJ", artworkInitials("Elton John"))
        assertEquals("?", artworkInitials("   "))
    }
}
