package com.raziber.chordsapp.data.local

import com.raziber.chordsapp.domain.model.Song

fun SongEntity.toDomain(): Song = Song(
    id = id,
    title = title,
    artist = artist,
    sourceUrl = sourceUrl,
    rawContent = rawContent,
    ugTabId = ugTabId,
    tonality = tonality,
    capo = capo,
    difficulty = difficulty,
    tuning = tuning,
    bpm = bpm,
    albumCoverUrl = albumCoverUrl,
    artistCoverUrl = artistCoverUrl,
    votes = votes,
)

fun Song.toEntity(): SongEntity = SongEntity(
    id = id,
    title = title,
    artist = artist,
    rawContent = rawContent,
    parsedContent = null,
    ugTabId = ugTabId,
    tonality = tonality,
    capo = capo,
    difficulty = difficulty,
    tuning = tuning,
    bpm = bpm,
    albumCoverUrl = albumCoverUrl,
    artistCoverUrl = artistCoverUrl,
    votes = votes,
    chordShapes = null,
    otherVersions = null,
    songStats = null,
    sourceUrl = sourceUrl,
    contentVersion = null,
    createdAt = null,
)
