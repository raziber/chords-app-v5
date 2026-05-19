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
    @SerialName("user_id") val userId: String? = null
)

// TODO(step 3): replace once SongDto/repo are rewritten for the global catalog.
fun SongDto.toEntity() = SongEntity(
    id = id,
    title = title,
    artist = artist,
    rawContent = rawContent,
    parsedContent = null,
    ugTabId = null,
    tonality = null,
    capo = null,
    difficulty = null,
    tuning = null,
    bpm = null,
    albumCoverUrl = null,
    artistCoverUrl = null,
    votes = null,
    chordShapes = null,
    otherVersions = null,
    songStats = null,
    sourceUrl = id,
    contentVersion = null,
    createdAt = null
)
