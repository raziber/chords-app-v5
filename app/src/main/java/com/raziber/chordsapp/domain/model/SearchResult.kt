package com.raziber.chordsapp.domain.model

data class SearchResult(
    val id: String,
    val title: String,
    val artist: String,
    val type: String,
    val rating: Float,
    val votes: Int,
    val tabUrl: String,
    val contentVersion: Int?,
    val albumCoverUrl: String? = null,
    val artistCoverUrl: String? = null,
)

data class SearchPage(
    val results: List<SearchResult>,
    val hasMore: Boolean,
    // How many UG result pages were consumed to build this SearchPage's UG portion.
    // 0 means no UG fetch contributed (e.g. the DB-only first emission). >=1 when UG
    // contributed; values >1 indicate the repo skipped past pages that were emptied
    // out by the Pro/Official filter. Callers advance their cursor by this much
    // instead of by 1 so the next request doesn't re-fetch already-consumed pages.
    val pagesConsumed: Int = 0
)
