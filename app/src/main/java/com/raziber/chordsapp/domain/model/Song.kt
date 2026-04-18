package com.raziber.chordsapp.domain.model

data class Song(
    val id: String,
    val title: String,
    val artist: String,
    val rawContent: String,
    val metadata: String? = null
)
