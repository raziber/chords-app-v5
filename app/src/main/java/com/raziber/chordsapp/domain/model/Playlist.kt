package com.raziber.chordsapp.domain.model

const val PLAYLIST_KIND_USER = "user"
const val PLAYLIST_KIND_LIKED = "liked"

// Synthetic id used to render a Liked card before the Supabase row exists, so
// the UI doesn't have to wait on a network round-trip to render the library.
const val SYNTHETIC_LIKED_ID = "__synthetic_liked__"

data class Playlist(
    val id: String,
    val userId: String,
    val name: String,
    val kind: String,
    val createdAt: Long,
    val updatedAt: Long,
)

data class PlaylistRow(
    val playlist: Playlist,
    val songCount: Int,
    val coverUrls: List<String>,
)
