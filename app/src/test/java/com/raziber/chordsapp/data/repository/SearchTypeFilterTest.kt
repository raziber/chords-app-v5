package com.raziber.chordsapp.data.repository

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SearchTypeFilterTest {

    @Test
    fun `chords tab bass ukulele are kept`() {
        listOf("Chords", "Tab", "Bass", "Ukulele").forEach {
            assertTrue("expected $it to be allowed", isAllowedSearchType(it))
        }
    }

    @Test
    fun `video drums guitar-pro power pro official are dropped`() {
        listOf("Video", "Drums", "Guitar Pro", "Power", "Pro", "Official").forEach {
            assertFalse("expected $it to be dropped", isAllowedSearchType(it))
        }
    }

    @Test
    fun `match is case-insensitive`() {
        assertTrue(isAllowedSearchType("chords"))
        assertTrue(isAllowedSearchType("BASS"))
        assertFalse(isAllowedSearchType("video"))
    }

    @Test
    fun `unknown or empty types are dropped`() {
        assertFalse(isAllowedSearchType(""))
        assertFalse(isAllowedSearchType("Something Else"))
    }
}
