package com.raziber.chordsapp.data.local

import com.raziber.chordsapp.domain.model.Song

fun SongEntity.toDomain(): Song = Song(
    id = id,
    title = title,
    artist = artist,
    rawContent = rawContent,
    metadata = metadata
)

fun Song.toEntity(): SongEntity = SongEntity(
    id = id,
    title = title,
    artist = artist,
    rawContent = rawContent,
    metadata = metadata
)
