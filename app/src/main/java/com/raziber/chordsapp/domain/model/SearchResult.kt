package com.raziber.chordsapp.domain.model

data class SearchResult(
    val id: String,
    val title: String,
    val artist: String,
    val type: String,
    val rating: Float,
    val votes: Int,
    val tabUrl: String,
    val contentVersion: Int?
)

data class SearchPage(
    val results: List<SearchResult>,
    val hasMore: Boolean
)
