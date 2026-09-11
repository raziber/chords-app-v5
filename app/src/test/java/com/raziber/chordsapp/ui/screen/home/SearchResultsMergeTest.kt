package com.raziber.chordsapp.ui.screen.home

import com.raziber.chordsapp.domain.model.SearchResult
import org.junit.Assert.assertEquals
import org.junit.Test

class SearchResultsMergeTest {

    private fun result(
        id: String,
        votes: Int,
        title: String = "t-$id",
        tabUrl: String = "https://tabs.ultimate-guitar.com/tab/artist/song-${id.hashCode()}-chords-${id.hashCode()}"
    ): SearchResult = SearchResult(
        id = id,
        title = title,
        artist = "a",
        type = "Chords",
        rating = 0f,
        votes = votes,
        tabUrl = tabUrl,
        contentVersion = null
    )

    // Build a UG-shaped URL: /tab/artist/<slug>-chords-<numeric tabId>. The numeric
    // suffix is what `songSlugFromTabUrl` strips, so two rows with different tabIds
    // but the same slug collapse to one entry.
    private var nextTabId = 1000
    private fun forSong(id: String, votes: Int, slug: String): SearchResult = result(
        id = id,
        votes = votes,
        tabUrl = "https://tabs.ultimate-guitar.com/tab/artist/$slug-chords-${nextTabId++}"
    )

    @Test
    fun `dedups same song across pages keeping highest votes`() {
        val page1 = listOf(forSong("1", 10, "love-song"), forSong("2", 5, "other"))
        // Different transcription (different tabId) of "love-song" on page 2.
        val page2 = listOf(forSong("99", 20, "love-song"), forSong("3", 1, "third"))

        val merged = mergePagedResults(page1, page2)

        assertEquals(3, merged.size)
        // The "love-song" entry should be the higher-voted one.
        val loveSong = merged.first { it.title == "t-99" }
        assertEquals(20, loveSong.votes)
    }

    @Test
    fun `keeps existing entry when incoming has fewer votes`() {
        val page1 = listOf(forSong("1", 100, "love-song"))
        val page2 = listOf(forSong("99", 5, "love-song"))

        val merged = mergePagedResults(page1, page2)

        assertEquals(1, merged.size)
        assertEquals(100, merged.single().votes)
    }

    @Test
    fun `preserves first-occurrence position when updating votes`() {
        val page1 = listOf(
            forSong("a1", 1, "alpha"),
            forSong("b1", 1, "beta"),
            forSong("c1", 1, "gamma")
        )
        val page2 = listOf(forSong("b2", 999, "beta"))

        val merged = mergePagedResults(page1, page2)

        assertEquals(listOf("alpha", "beta", "gamma"), merged.map { slugOf(it) })
        assertEquals(999, merged.first { slugOf(it) == "beta" }.votes)
    }

    @Test
    fun `resuming a search keeps the visible order while appending newly found songs`() {
        // The first list is what the user saw before opening a song. On Back, the
        // database-only response can arrive before UG finishes again; it must not reshuffle
        // the visible list while that refresh is in progress.
        val visibleBeforeNavigation = listOf(
            forSong("ug-1", 10, "first"),
            forSong("ug-2", 20, "second"),
            forSong("ug-3", 30, "third"),
        )
        val resumedResponse = listOf(
            forSong("db-2", 99, "second"),
            forSong("db-4", 5, "fourth"),
        )

        val merged = mergePagedResults(visibleBeforeNavigation, resumedResponse)

        assertEquals(listOf("first", "second", "third", "fourth"), merged.map(::slugOf))
        assertEquals(99, merged[1].votes)
    }

    @Test
    fun `dedups duplicates within incoming page`() {
        val merged = mergePagedResults(
            existing = emptyList(),
            incoming = listOf(
                forSong("u1", 3, "uku"),
                forSong("u2", 7, "uku"),
                forSong("u3", 2, "uku")
            )
        )

        assertEquals(1, merged.size)
        assertEquals(7, merged.single().votes)
    }

    @Test
    fun `entries without tab url fall back to id-based dedup`() {
        val a = result(id = "x", votes = 1, tabUrl = "")
        val bSameId = result(id = "x", votes = 99, tabUrl = "")
        val c = result(id = "y", votes = 1, tabUrl = "")

        val merged = mergePagedResults(listOf(a, c), listOf(bSameId))

        assertEquals(2, merged.size)
        assertEquals(99, merged.first { it.id == "x" }.votes)
    }

    @Test
    fun `empty inputs return empty`() {
        assertEquals(emptyList<SearchResult>(), mergePagedResults(emptyList(), emptyList()))
    }

    private fun slugOf(r: SearchResult): String =
        // Pull "song" segment for assertion convenience: /tab/artist/<slug>
        r.tabUrl.substringAfter("/tab/artist/").substringBefore("-chords-")
}
