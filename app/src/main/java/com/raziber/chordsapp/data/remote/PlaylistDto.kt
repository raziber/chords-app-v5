package com.raziber.chordsapp.data.remote

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class PlaylistDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    val name: String,
    val kind: String,
    @SerialName("created_at") val createdAt: String,
    @SerialName("updated_at") val updatedAt: String,
)

@Serializable
data class PlaylistInsertDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    val name: String,
    val kind: String,
)

@Serializable
data class PlaylistRenameDto(val name: String)

@Serializable
data class PlaylistItemDto(
    @SerialName("playlist_id") val playlistId: String,
    @SerialName("song_id") val songId: String,
    @SerialName("added_at") val addedAt: String,
)

@Serializable
data class PlaylistItemInsertDto(
    @SerialName("playlist_id") val playlistId: String,
    @SerialName("song_id") val songId: String,
)
