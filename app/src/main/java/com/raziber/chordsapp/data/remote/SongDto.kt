package com.raziber.chordsapp.data.remote

import com.raziber.chordsapp.data.local.SongEntity
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class SongDto(
    val id: String,
    val title: String,
    val artist: String,
    @SerialName("raw_content") val rawContent: String,
    val metadata: String? = null,
    @SerialName("user_id") val userId: String? = null
)

fun SongDto.toEntity() = SongEntity(
    id = id,
    title = title,
    artist = artist,
    rawContent = rawContent,
    metadata = metadata
)
