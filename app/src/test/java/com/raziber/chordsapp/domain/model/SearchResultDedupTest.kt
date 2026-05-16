package com.raziber.chordsapp.domain.model

import org.junit.Assert.assertEquals
import org.junit.Test

class SearchResultDedupTest {

    private fun result(id: String, tabUrl: String, type: String = "Chords"): SearchResult =
        SearchResult(
            id = id,
            title = "t",
            artist = "a",
            type = type,
            rating = 0f,
            votes = 0,
            tabUrl = tabUrl,
            contentVersion = null
        )

    @Test
    fun `slug strips trailing tab id and type suffix`() {
        assertEquals(
            "/tab/elvis-presley/cant-help-falling-in-love",
            songSlugFromTabUrl("https://tabs.ultimate-guitar.com/tab/elvis-presley/cant-help-falling-in-love-chords-12345")
        )
    }

    @Test
    fun `slug strips trailing version marker`() {
        assertEquals(
            "/tab/justin-bieber/love-yourself",
            songSlugFromTabUrl("https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-ver-8-chords-12345")
        )
    }

    @Test
    fun `slug strips version marker after type`() {
        // The same song occasionally has the order swapped: ...-chords-ver-N-<id>.
        assertEquals(
            "/tab/justin-bieber/love-yourself",
            songSlugFromTabUrl("https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-chords-ver-8-12345")
        )
    }

    @Test
    fun `plain song and ver-N variant resolve to same slug`() {
        val plain = songSlugFromTabUrl("https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-chords-1")
        val verN = songSlugFromTabUrl("https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-ver-8-chords-2")
        assertEquals(plain, verN)
    }

    @Test
    fun `slug is host-agnostic across www and tabs subdomains`() {
        val a = songSlugFromTabUrl("https://www.ultimate-guitar.com/tab/taylor-swift/love-story-chords-1")
        val b = songSlugFromTabUrl("https://tabs.ultimate-guitar.com/tab/taylor-swift/love-story-chords-2")
        assertEquals(a, b)
    }

    @Test
    fun `slug collapses chords and ukulele variants of same song`() {
        val chord = songSlugFromTabUrl("https://tabs.ultimate-guitar.com/tab/elvis/cant-help-falling-in-love-chords-1")
        val uke = songSlugFromTabUrl("https://tabs.ultimate-guitar.com/tab/elvis/cant-help-falling-in-love-ukulele-2")
        assertEquals(chord, uke)
    }

    @Test
    fun `slug strips query string and fragment`() {
        assertEquals(
            "/tab/foo/bar",
            songSlugFromTabUrl("https://tabs.ultimate-guitar.com/tab/foo/bar-chords-1?utm=x#frag")
        )
    }

    @Test
    fun `slug returns empty when url has no tab segment`() {
        assertEquals("", songSlugFromTabUrl(""))
        assertEquals("", songSlugFromTabUrl("https://example.com/some/page"))
    }

    @Test
    fun `dedupKey falls back to id when url is blank`() {
        val r = result(id = "abc-123", tabUrl = "")
        assertEquals("abc-123", r.dedupKey())
    }

    @Test
    fun `dedupKey of db row and ug row for same song match when type matches`() {
        val db = result(id = "uuid-1", tabUrl = "https://www.ultimate-guitar.com/tab/taylor-swift/love-story-chords-100")
        val ug = result(id = "987654", tabUrl = "https://tabs.ultimate-guitar.com/tab/taylor-swift/love-story-chords-987654")
        assertEquals(db.dedupKey(), ug.dedupKey())
    }

    @Test
    fun `real UG urls for Love Yourself collapse to single chord and tabs and ukulele rows`() {
        // Ten real URLs pulled from a live UG search for "love yourself" — Google
        // index, April 2026. The "(ver N)" text UG shows in titles is NOT in the URL;
        // every chord variant shares the path `/tab/justin-bieber/love-yourself-chords-<tabId>`.
        val rows = listOf(
            "https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-chords-1780199" to "Chords",
            "https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-chords-1780295" to "Chords",
            "https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-tabs-1830610" to "Tab",
            "https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-chords-1828613" to "Chords",
            "https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-ukulele-1787648" to "Ukulele",
            "https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-chords-1797946" to "Chords",
            "https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-chords-3095717" to "Chords",
            "https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-chords-1798880" to "Chords",
            "https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-tabs-1785237" to "Tab",
            "https://tabs.ultimate-guitar.com/tab/justin-bieber/love-yourself-official-chords-1961497" to "Chords"
        )
        val keys = rows.mapIndexed { i, (url, type) ->
            result(id = i.toString(), tabUrl = url, type = type).dedupKey()
        }
        val grouped = keys.groupBy { it }
        // Sanity: print so we can see if a real run ever produces a different shape.
        grouped.forEach { (key, group) -> println("[real-ug] $key x${group.size}") }
        // Three groups expected: Chords, Tab, Ukulele.
        assertEquals(3, grouped.size)
    }

    @Test
    fun `typeFromTabUrl extracts canonical type from trailing marker`() {
        assertEquals("Chords", typeFromTabUrl("https://tabs.ultimate-guitar.com/tab/a/song-chords-12345"))
        assertEquals("Tab", typeFromTabUrl("https://tabs.ultimate-guitar.com/tab/a/song-tab-12345"))
        assertEquals("Tab", typeFromTabUrl("https://tabs.ultimate-guitar.com/tab/a/song-tabs-12345"))
        assertEquals("Bass", typeFromTabUrl("https://tabs.ultimate-guitar.com/tab/a/song-bass-12345"))
        assertEquals("Ukulele", typeFromTabUrl("https://tabs.ultimate-guitar.com/tab/a/song-ukulele-12345"))
    }

    @Test
    fun `typeFromTabUrl handles ver-N before and after the type marker`() {
        assertEquals("Chords", typeFromTabUrl("https://tabs.ultimate-guitar.com/tab/a/song-ver-8-chords-12345"))
        assertEquals("Chords", typeFromTabUrl("https://tabs.ultimate-guitar.com/tab/a/song-chords-ver-8-12345"))
    }

    @Test
    fun `typeFromTabUrl is host-agnostic and ignores query or fragment`() {
        assertEquals("Chords", typeFromTabUrl("https://www.ultimate-guitar.com/tab/a/song-chords-1?utm=x"))
        assertEquals("Tab", typeFromTabUrl("https://tabs.ultimate-guitar.com/tab/a/song-tab-1#frag"))
    }

    @Test
    fun `typeFromTabUrl scans right-to-left so song titles containing type words don't shadow the marker`() {
        // Hypothetical: a song title with the word "bass" in it. The structural
        // type marker is still the right-most one.
        assertEquals(
            "Chords",
            typeFromTabUrl("https://tabs.ultimate-guitar.com/tab/a/walking-bass-song-chords-12345")
        )
    }

    @Test
    fun `typeFromTabUrl returns null when no recognised marker is present`() {
        assertEquals(null, typeFromTabUrl(""))
        assertEquals(null, typeFromTabUrl("https://example.com/some/page"))
        // "drums"/"video"/"official" are not in the allowlist so callers shouldn't
        // see them as a valid type — return null and let the caller decide.
        assertEquals(null, typeFromTabUrl("https://tabs.ultimate-guitar.com/tab/a/song-drums-1"))
    }

    @Test
    fun `dedupKey keeps chords and ukulele of same song as distinct rows`() {
        val chords = result(
            id = "1",
            tabUrl = "https://tabs.ultimate-guitar.com/tab/elvis/cant-help-falling-in-love-chords-1",
            type = "Chords"
        )
        val uke = result(
            id = "2",
            tabUrl = "https://tabs.ultimate-guitar.com/tab/elvis/cant-help-falling-in-love-ukulele-2",
            type = "Ukulele"
        )
        org.junit.Assert.assertNotEquals(chords.dedupKey(), uke.dedupKey())
    }
}
