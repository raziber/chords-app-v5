package com.raziber.chordsapp.ui.screen.home

import com.raziber.chordsapp.domain.model.SearchResult
import com.raziber.chordsapp.domain.model.songSlugFromTabUrl

/**
 * A song with all its available transcription types collapsed under one entry.
 * `primary` is what tapping the row opens (highest-voted variant); `variants`
 * lists every type for the same song, sorted by votes descending. `variants`
 * always contains at least `primary`.
 */
data class SearchResultGroup(
    val primary: SearchResult,
    val variants: List<SearchResult>
) {
    val key: String get() = groupKey(primary)
}

/**
 * Collapses a flat result list into one entry per song, regardless of type
 * (chords / tab / ukulele / bass / ...). Position is fixed by the song's
 * first occurrence so the list does not reshuffle when a higher-voted variant
 * arrives later. Within a group, variants are ordered by votes desc.
 *
 * Sibling to [mergePagedResults]: merge dedupes transcriptions *within* a
 * type, this groups types *within* a song.
 */
internal fun groupResultsBySong(results: List<SearchResult>): List<SearchResultGroup> {
    if (results.isEmpty()) return emptyList()
    val buckets = LinkedHashMap<String, MutableList<SearchResult>>(results.size)
    for (r in results) {
        buckets.getOrPut(groupKey(r)) { mutableListOf() }.add(r)
    }
    return buckets.values.map { bucket ->
        // Primary is the first-seen variant, not the highest-voted one. This pins the
        // row's title/subtitle so it doesn't flip when UG arrives a moment after the
        // DB-only first emission and adds higher-voted variants for the same song.
        // Variants are still sorted by votes desc for the dropdown.
        val sorted = bucket.sortedWith(compareByDescending<SearchResult> { it.votes }.thenBy { it.type })
        SearchResultGroup(primary = bucket.first(), variants = sorted)
    }
}

private fun groupKey(r: SearchResult): String {
    val slug = songSlugFromTabUrl(r.tabUrl)
    return if (slug.isEmpty()) r.id else slug
}
