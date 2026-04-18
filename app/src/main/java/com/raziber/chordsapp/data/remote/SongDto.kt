package com.raziber.chordsapp.data.remote

data class SongDto(
    val id: String,
    val title: String,
    val artist: String,
    val rawContent: String,
    val metadata: String?
)
