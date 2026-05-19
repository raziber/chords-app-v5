package com.raziber.chordsapp.data.local

import com.raziber.chordsapp.data.remote.PlaylistDto
import com.raziber.chordsapp.data.remote.PlaylistItemDto
import com.raziber.chordsapp.domain.model.Playlist
import kotlinx.datetime.Instant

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
    createdAt = Instant.parse(createdAt).toEpochMilliseconds(),
    updatedAt = Instant.parse(updatedAt).toEpochMilliseconds(),
)

fun PlaylistItemDto.toEntity(): PlaylistItemEntity = PlaylistItemEntity(
    playlistId = playlistId,
    songId = songId,
    addedAt = Instant.parse(addedAt).toEpochMilliseconds(),
)
