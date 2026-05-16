package com.raziber.chordsapp.ui.screen.song

import com.raziber.chordsapp.data.remote.TabVersionDto
import com.raziber.chordsapp.data.repository.canonicalSearchType

/**
 * One row in the song-page version switcher: the highest-voted transcription of
 * a given type (Chords / Tab / Bass / Ukulele) for the currently-open song.
 */
internal data class SongTypeOption(
    val type: String,
    val votes: Int,
    val tabUrl: String,
)

/**
 * Collapses `ParsedSongDto.versions` (which lists every UG transcription —
 * multiple per type) into one entry per type, picking the highest-voted variant
 * for each. Filters by the same allowlist used for search results so the
 * dropdown can never offer Drums / Video / Guitar Pro / Tab Pro rows the user
 * has explicitly excluded.
 *
 * Sorted by votes desc. Returns an empty list when no allowed types are present
 * (the caller should hide the switcher entirely in that case).
 */
internal fun groupTypesFromTabVersions(versions: List<TabVersionDto>): List<SongTypeOption> {
    if (versions.isEmpty()) return emptyList()
    val buckets = LinkedHashMap<String, SongTypeOption>()
    for (v in versions) {
        val canonical = canonicalSearchType(v.type) ?: continue
        val existing = buckets[canonical]
        if (existing == null || v.votes > existing.votes) {
            buckets[canonical] = SongTypeOption(
                type = canonical,
                votes = v.votes,
                tabUrl = v.tabUrl,
            )
        }
    }
    return buckets.values.sortedByDescending { it.votes }
}
