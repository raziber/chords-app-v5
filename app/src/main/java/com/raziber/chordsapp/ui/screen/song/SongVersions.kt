package com.raziber.chordsapp.ui.screen.song

import com.raziber.chordsapp.data.remote.TabVersionDto
import com.raziber.chordsapp.data.repository.canonicalSearchType
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * One row in the song-page version switcher: the highest-voted transcription of
 * a given type (Chords / Tab / Bass / Ukulele) for the currently-open song.
 *
 * Serializable so the list can be threaded through the nav graph as a JSON arg
 * — needed because UG's per-page `versions` field only lists same-instrument
 * variants on non-chords pages, so the cross-instrument list discovered on the
 * chords page would otherwise be lost on the first switch.
 */
@Serializable
data class SongTypeOption(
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
private val OptionsJson = Json { ignoreUnknownKeys = true }

/** JSON-encodes the option list for embedding into a nav route arg. */
internal fun encodeSongTypeOptions(options: List<SongTypeOption>): String =
    OptionsJson.encodeToString(kotlinx.serialization.builtins.ListSerializer(SongTypeOption.serializer()), options)

/**
 * Inverse of [encodeSongTypeOptions]. Returns null when the input is null, blank,
 * or unparseable so callers can fall back to deriving options from the parsed
 * song's `versions` field.
 */
internal fun decodeSongTypeOptions(json: String?): List<SongTypeOption>? {
    if (json.isNullOrBlank()) return null
    return runCatching {
        OptionsJson.decodeFromString(
            kotlinx.serialization.builtins.ListSerializer(SongTypeOption.serializer()),
            json
        )
    }.getOrNull()
}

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
