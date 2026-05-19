package com.raziber.chordsapp.data.local

import com.raziber.chordsapp.domain.model.Song

// TODO(step 3): rewrite once the domain Song model is replaced. For now
// keep just enough surface to compile against the new entity shape.

fun SongEntity.toDomain(): Song = Song(
    id = id,
    title = title,
    artist = artist,
    rawContent = rawContent.orEmpty(),
    metadata = null
)

fun Song.toEntity(): SongEntity = SongEntity(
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
