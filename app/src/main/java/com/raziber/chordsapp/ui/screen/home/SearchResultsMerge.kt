package com.raziber.chordsapp.ui.screen.home

import com.raziber.chordsapp.domain.model.SearchResult
import com.raziber.chordsapp.domain.model.dedupKey

/**
 * Merge a new page of search results into the existing list, keeping a single
 * entry per song (the version with the most votes). Position of each song is
 * fixed by its first occurrence so the list does not reshuffle as new pages
 * arrive. Identity is `SearchResult.dedupKey()`, which is the song-level URL
 * slug — this collapses multiple transcriptions of the same song that arrive
 * on different pages.
 */
internal fun mergePagedResults(
    existing: List<SearchResult>,
    incoming: List<SearchResult>
): List<SearchResult> {
    val byKey = LinkedHashMap<String, SearchResult>(existing.size + incoming.size)
    for (r in existing) {
        val prev = byKey[r.dedupKey()]
        if (prev == null || r.votes > prev.votes) byKey[r.dedupKey()] = r
    }
    for (r in incoming) {
        val prev = byKey[r.dedupKey()]
        if (prev == null || r.votes > prev.votes) byKey[r.dedupKey()] = r
    }
    return byKey.values.toList()
}
