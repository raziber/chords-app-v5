package com.raziber.chordsapp.ui.screen.home

import com.raziber.chordsapp.domain.model.SearchResult
import org.junit.Assert.assertEquals
import org.junit.Test

class SearchResultGroupTest {

    private fun result(
        id: String,
        slug: String,
        type: String,
        votes: Int,
    ): SearchResult = SearchResult(
        id = id,
        title = "t-$slug",
        artist = "a",
        type = type,
        rating = 0f,
        votes = votes,
        // Note: slug-only URL — `songSlugFromTabUrl` strips trailing type/tabId markers,
        // so different types collapse under the same key.
        tabUrl = "https://tabs.ultimate-guitar.com/tab/artist/$slug-${type.lowercase()}-${id.hashCode()}",
        contentVersion = null
    )

    @Test
    fun `collapses different types of the same song into one group`() {
        val chords = result("1", "love-song", "Chords", votes = 10)
        val tab = result("2", "love-song", "Tab", votes = 50)
        val ukulele = result("3", "love-song", "Ukulele", votes = 3)

        val grouped = groupResultsBySong(listOf(chords, tab, ukulele))

        assertEquals(1, grouped.size)
        val group = grouped.single()
        assertEquals("Chords", group.primary.type)
        assertEquals(listOf("Tab", "Chords", "Ukulele"), group.variants.map { it.type })
    }

    @Test
    fun `keeps separate groups for different songs`() {
        val a = result("1", "alpha", "Chords", votes = 1)
        val b = result("2", "beta", "Chords", votes = 1)
        val c = result("3", "gamma", "Chords", votes = 1)

        val grouped = groupResultsBySong(listOf(a, b, c))

        assertEquals(listOf("alpha", "beta", "gamma"), grouped.map { it.primary.title.removePrefix("t-") })
    }

    @Test
    fun `preserves first-occurrence position of each song`() {
        val betaChords = result("b1", "beta", "Chords", votes = 1)
        val alphaChords = result("a1", "alpha", "Chords", votes = 1)
        val alphaTab = result("a2", "alpha", "Tab", votes = 999)

        // beta appears first; alpha appears second. Even though alpha-tab is the
        // highest-voted overall, alpha's group should stay in position 2.
        val grouped = groupResultsBySong(listOf(betaChords, alphaChords, alphaTab))

        assertEquals(listOf("beta", "alpha"), grouped.map { it.primary.title.removePrefix("t-") })
        assertEquals("Chords", grouped[1].primary.type)
    }

    @Test
    fun `single-version song still yields a group with one variant`() {
        val only = result("1", "solo", "Chords", votes = 4)

        val grouped = groupResultsBySong(listOf(only))

        assertEquals(1, grouped.size)
        assertEquals(1, grouped.single().variants.size)
        assertEquals(only, grouped.single().primary)
    }

    @Test
    fun `empty input returns empty list`() {
        assertEquals(emptyList<SearchResultGroup>(), groupResultsBySong(emptyList()))
    }

    @Test
    fun `rows without tab url fall back to id-based grouping`() {
        val a = SearchResult("x", "T1", "A", "Chords", 0f, 1, tabUrl = "", contentVersion = null)
        val b = SearchResult("x", "T2", "A", "Tab", 0f, 9, tabUrl = "", contentVersion = null)
        val c = SearchResult("y", "T3", "A", "Chords", 0f, 1, tabUrl = "", contentVersion = null)

        val grouped = groupResultsBySong(listOf(a, b, c))

        assertEquals(2, grouped.size)
        assertEquals(2, grouped.first { it.primary.id == "x" }.variants.size)
        assertEquals("Chords", grouped.first { it.primary.id == "x" }.primary.type)
    }
}
