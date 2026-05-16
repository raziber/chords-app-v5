package com.raziber.chordsapp.ui.screen.song

import com.raziber.chordsapp.data.remote.TabVersionDto
import org.junit.Assert.assertEquals
import org.junit.Test

class SongVersionsTest {

    private fun v(type: String, votes: Int, url: String = "https://tabs.ultimate-guitar.com/tab/a/song-${type.lowercase()}-${votes}"): TabVersionDto =
        TabVersionDto(type = type, votes = votes, tabUrl = url)

    @Test
    fun `groups by type and keeps the highest-voted variant of each`() {
        val options = groupTypesFromTabVersions(
            listOf(
                v("Chords", votes = 10),
                v("Chords", votes = 200),
                v("Chords", votes = 50),
                v("Tab", votes = 30),
            )
        )

        // Chords keeps the 200-vote variant; Tab keeps its single 30-vote entry.
        assertEquals(2, options.size)
        assertEquals("Chords" to 200, options[0].type to options[0].votes)
        assertEquals("Tab" to 30, options[1].type to options[1].votes)
    }

    @Test
    fun `sorts result by votes descending`() {
        val options = groupTypesFromTabVersions(
            listOf(
                v("Bass", votes = 5),
                v("Chords", votes = 100),
                v("Ukulele", votes = 25),
            )
        )

        assertEquals(listOf("Chords", "Ukulele", "Bass"), options.map { it.type })
    }

    @Test
    fun `filters out types that are not in the search allowlist`() {
        val options = groupTypesFromTabVersions(
            listOf(
                v("Chords", votes = 10),
                v("Drums", votes = 999),
                v("Video", votes = 999),
                v("Guitar Pro", votes = 999),
                v("Power", votes = 999),
                v("Official", votes = 999),
                v("Tab Pro", votes = 999),
                v("Pro", votes = 999),
            )
        )

        // Only Chords survives — Drums/Video/Guitar Pro/Power/Official/Tab Pro/Pro
        // are excluded by the same allowlist used for search rows.
        assertEquals(listOf("Chords"), options.map { it.type })
    }

    @Test
    fun `normalizes input casing to canonical type names`() {
        val options = groupTypesFromTabVersions(
            listOf(
                v("chords", votes = 10),
                v("CHORDS", votes = 20),
                v("ChOrDs", votes = 5),
            )
        )

        assertEquals(1, options.size)
        assertEquals("Chords", options[0].type)
        assertEquals(20, options[0].votes)
    }

    @Test
    fun `picks the tabUrl of the highest-voted variant`() {
        val winner = v("Chords", votes = 100, url = "https://winner")
        val loser = v("Chords", votes = 1, url = "https://loser")

        val options = groupTypesFromTabVersions(listOf(loser, winner))

        assertEquals(1, options.size)
        assertEquals("https://winner", options[0].tabUrl)
    }

    @Test
    fun `empty input returns empty list`() {
        assertEquals(emptyList<SongTypeOption>(), groupTypesFromTabVersions(emptyList()))
    }

    @Test
    fun `normalizes UG aliases used in tab_view versions field`() {
        // UG's tab_view.versions emits compound labels ("Tabs", "Ukulele Chords",
        // "Bass Tabs") that mean the same instrument variant as the singular names
        // used in search rows. They should collapse onto the canonical labels and
        // not be dropped by the allowlist.
        val options = groupTypesFromTabVersions(
            listOf(
                v("Chords", votes = 421),
                v("Tabs", votes = 734),
                v("Ukulele Chords", votes = 1484),
                v("Bass Tabs", votes = 50),
            )
        )

        assertEquals(listOf("Ukulele", "Tab", "Chords", "Bass"), options.map { it.type })
    }

    @Test
    fun `real UG payload for Love Yourself produces 3 instrument options`() {
        // Captured live from logcat for the Justin Bieber Love Yourself page —
        // versions=[Official(1095), Chords(421), Chords(239), Chords(36),
        //           Ukulele Chords(1484), Tabs(734), Video(5), Pro(240)].
        // Official/Pro/Video are excluded; the three remaining instruments
        // (Chords, Tab, Ukulele) should all show in the switcher.
        val options = groupTypesFromTabVersions(
            listOf(
                v("Official", votes = 1095),
                v("Chords", votes = 421),
                v("Chords", votes = 239),
                v("Chords", votes = 36),
                v("Ukulele Chords", votes = 1484),
                v("Tabs", votes = 734),
                v("Video", votes = 5),
                v("Pro", votes = 240),
            )
        )

        assertEquals(listOf("Ukulele", "Tab", "Chords"), options.map { it.type })
        assertEquals(listOf(1484, 734, 421), options.map { it.votes })
    }

    @Test
    fun `all-disallowed input returns empty list`() {
        val options = groupTypesFromTabVersions(
            listOf(v("Drums", votes = 1), v("Video", votes = 2))
        )
        assertEquals(emptyList<SongTypeOption>(), options)
    }

    @Test
    fun `encode then decode roundtrips the option list`() {
        val original = listOf(
            SongTypeOption(type = "Chords", votes = 421, tabUrl = "https://tabs.ultimate-guitar.com/tab/a/song-chords-1"),
            SongTypeOption(type = "Tab", votes = 734, tabUrl = "https://tabs.ultimate-guitar.com/tab/a/song-tabs-2"),
            SongTypeOption(type = "Ukulele", votes = 1484, tabUrl = "https://tabs.ultimate-guitar.com/tab/a/song-ukulele-3"),
        )

        val json = encodeSongTypeOptions(original)
        val decoded = decodeSongTypeOptions(json)

        assertEquals(original, decoded)
    }

    @Test
    fun `decode returns null for null blank or garbage input`() {
        assertEquals(null, decodeSongTypeOptions(null))
        assertEquals(null, decodeSongTypeOptions(""))
        assertEquals(null, decodeSongTypeOptions("not json"))
    }
}
