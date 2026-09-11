package com.raziber.chordsapp.data.local

import com.raziber.chordsapp.data.remote.PlaylistDto
import com.raziber.chordsapp.data.remote.PlaylistItemDto
import com.raziber.chordsapp.domain.model.Playlist
import kotlinx.datetime.Instant

/** Accepts RFC 3339 plus the PostgreSQL timestamptz rendering in legacy backups. */
internal fun parseRemoteTimestamp(value: String): Long {
    val rfc3339 = value.trim()
        .replaceFirst(" ", "T")
        .replace(Regex("([+-]\\d{2})(\\d{2})$"), "$1:$2")
        .replace(Regex("([+-]\\d{2})$"), "$1:00")
    return Instant.parse(rfc3339).toEpochMilliseconds()
}

fun PlaylistEntity.toDomain(): Playlist = Playlist(
    id = id,
    userId = userId,
    name = name,
    kind = kind,
    createdAt = createdAt,
    updatedAt = updatedAt,
)

fun Playlist.toEntity(): PlaylistEntity = PlaylistEntity(
    id = id,
    userId = userId,
    name = name,
    kind = kind,
    createdAt = createdAt,
    updatedAt = updatedAt,
)

fun PlaylistDto.toEntity(): PlaylistEntity = PlaylistEntity(
    id = id,
    userId = userId,
    name = name,
    kind = kind,
    createdAt = parseRemoteTimestamp(createdAt),
    updatedAt = parseRemoteTimestamp(updatedAt),
)

fun PlaylistItemDto.toEntity(): PlaylistItemEntity = PlaylistItemEntity(
    playlistId = playlistId,
    songId = songId,
    addedAt = parseRemoteTimestamp(addedAt),
)
