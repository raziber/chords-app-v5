package com.raziber.chordsapp.data.remote

import com.raziber.chordsapp.data.local.SongEntity
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

fun ParsedSongDto.toSongEntity(sourceUrl: String, id: String): SongEntity = SongEntity(
    id = id,
    title = title,
    artist = artist,
    rawContent = rawContent,
    parsedContent = json.encodeToString(ListSerializer(SectionDto.serializer()), sections),
    ugTabId = null,
    tonality = tonality,
    capo = capo,
    difficulty = difficulty,
    tuning = tuning,
    bpm = bpm,
    albumCoverUrl = albumCoverUrl,
    artistCoverUrl = artistCoverUrl,
    votes = votes,
    chordShapes = json.encodeToString(
        MapSerializer(String.serializer(), ListSerializer(ChordShapeDto.serializer())),
        chordShapes
    ),
    otherVersions = json.encodeToString(ListSerializer(TabVersionDto.serializer()), versions),
    songStats = stats?.let { json.encodeToString(SongStatsDto.serializer(), it) },
    sourceUrl = sourceUrl,
    contentVersion = null,
    createdAt = System.currentTimeMillis(),
)
