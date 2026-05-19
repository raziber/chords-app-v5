package com.raziber.chordsapp.domain.model

data class Song(
    val id: String,
    val title: String,
    val artist: String,
    val sourceUrl: String,
    val rawContent: String?,
    val ugTabId: String? = null,
    val tonality: String? = null,
    val capo: Int? = null,
    val difficulty: String? = null,
    val tuning: String? = null,
    val bpm: Int? = null,
    val albumCoverUrl: String? = null,
    val artistCoverUrl: String? = null,
    val votes: Int? = null,
)
