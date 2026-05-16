package com.raziber.chordsapp.domain.model

/**
 * Stable per-song-per-type identity for de-duplication across DB+UG and across
 * pagination pages.
 *
 * UG returns one row per transcription (`data-tab-id`), so the same song can appear
 * under multiple ids and tab URLs. The URL slug `/tab/<artist>/<title>` is shared
 * across transcriptions and across types (chords / tab / ukulele / ...) of the same
 * song, and across the `www` and `tabs` UG subdomains. We key on slug **plus type**
 * so a chords version and a ukulele version of the same song stay as distinct rows
 * (intentional product choice — different instruments are different results), while
 * two transcriptions of the *same* type collapse to the highest-voted one.
 *
 * Falls back to `id` when no URL is available (e.g. a DB-only row that never had a
 * UG link).
 */
fun SearchResult.dedupKey(): String {
    val slug = songSlugFromTabUrl(tabUrl)
    return if (slug.isEmpty()) id else "$slug|$type"
}

// One trailing segment at a time. Stripped iteratively because UG URLs interleave
// these in different orders, e.g. `...love-yourself-ver-8-chords-12345` and
// `...love-yourself-chords-ver-8-12345` both occur in the wild.
private val TRAILING_SEGMENT = Regex(
    "-(?:ver-\\d+|\\d+|chords|tab|tabs|bass|ukulele|official|tab-pro|pro|guitar-pro|power|drums|video)$"
)

/**
 * Reduces a UG tab URL to its song-level slug, e.g.
 * `https://tabs.ultimate-guitar.com/tab/elvis-presley/cant-help-falling-in-love-chords-12345`
 *   → `/tab/elvis-presley/cant-help-falling-in-love`.
 *
 * Strips the trailing tab id, the type marker (`-chords`/`-ukulele`/...) and any
 * `-ver-N` version marker — UG uses these to disambiguate uploads of the same song
 * but they're noise for "is this the same song?".
 *
 * Host-agnostic so `www.ultimate-guitar.com` and `tabs.ultimate-guitar.com` collapse
 * to the same key. Returns "" when the URL has no `/tab/` segment.
 */
fun songSlugFromTabUrl(tabUrl: String): String {
    if (tabUrl.isBlank()) return ""
    val tabIdx = tabUrl.indexOf("/tab/")
    if (tabIdx < 0) return ""
    val path = tabUrl.substring(tabIdx).substringBefore('?').substringBefore('#')
    var slug = path
    while (true) {
        val stripped = slug.replace(TRAILING_SEGMENT, "")
        if (stripped == slug) return slug
        slug = stripped
    }
}

// Canonical capitalization matches ALLOWED_SEARCH_TYPES so callers can compare
// directly without case-folding.
private val URL_TOKEN_TO_TYPE = mapOf(
    "chords" to "Chords",
    "tab" to "Tab",
    "tabs" to "Tab",
    "bass" to "Bass",
    "ukulele" to "Ukulele",
)

/**
 * Extracts the transcription type from a UG tab URL by scanning the last path
 * segment's hyphen tokens for a known type marker (`chords`/`tab`/`tabs`/`bass`/
 * `ukulele`). Returns the canonical capitalization (`"Chords"`, `"Tab"`, ...) or
 * `null` if no marker is found.
 *
 * Robust to the swapped orderings UG produces in the wild — both
 * `...love-yourself-ver-8-chords-12345` and `...love-yourself-chords-ver-8-12345`
 * resolve to `"Chords"`.
 */
fun typeFromTabUrl(tabUrl: String): String? {
    if (tabUrl.isBlank()) return null
    val tabIdx = tabUrl.indexOf("/tab/")
    if (tabIdx < 0) return null
    val path = tabUrl.substring(tabIdx).substringBefore('?').substringBefore('#')
    val lastSegment = path.substringAfterLast('/')
    // Scan right-to-left so a song title containing the word "bass" or "tab"
    // (uncommon but possible) doesn't shadow the structural type marker, which
    // UG always places at the end of the slug just before the tab id / ver-N.
    for (token in lastSegment.split('-').asReversed()) {
        URL_TOKEN_TO_TYPE[token.lowercase()]?.let { return it }
    }
    return null
}
