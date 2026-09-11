package com.raziber.chordsapp.data.remote

import com.raziber.chordsapp.data.local.SongEntity
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

// Reconstruct a ParsedSongDto from a hydrated Room row. Returns null when the
// row is a stub (no parsed/raw content) so callers can fall back to a fetch.
fun SongEntity.toParsedDto(): ParsedSongDto? {
    if (parsedContent == null && rawContent == null) return null
    val sections = parsedContent?.let {
        runCatching { json.decodeFromString(ListSerializer(SectionDto.serializer()), it) }
            .getOrDefault(emptyList())
    } ?: emptyList()
    val shapes = chordShapes?.let {
        runCatching {
            json.decodeFromString(
                MapSerializer(String.serializer(), ListSerializer(ChordShapeDto.serializer())),
                it,
            )
        }.getOrDefault(emptyMap())
    } ?: emptyMap()
    val tabVersions = otherVersions?.let {
        runCatching { json.decodeFromString(ListSerializer(TabVersionDto.serializer()), it) }
            .getOrDefault(emptyList())
    } ?: emptyList()
    val statsDto = songStats?.let {
        runCatching { json.decodeFromString(SongStatsDto.serializer(), it) }.getOrNull()
    }
    return ParsedSongDto(
        id = id,
        ugTabId = ugTabId,
        title = title,
        artist = artist,
        tonality = tonality,
        capo = capo,
        tuning = tuning,
        difficulty = difficulty,
        sections = sections,
        chordShapes = shapes,
        rawContent = rawContent.orEmpty(),
        sourceUrl = sourceUrl,
        bpm = bpm,
        albumCoverUrl = albumCoverUrl,
        artistCoverUrl = artistCoverUrl,
        strummings = emptyList(),
        versions = tabVersions,
        stats = statsDto,
        votes = votes ?: 0,
    )
}

fun ParsedSongDto.toSongEntity(sourceUrl: String, id: String): SongEntity = SongEntity(
    id = id,
    title = title,
    artist = artist,
    rawContent = rawContent,
    parsedContent = json.encodeToString(ListSerializer(SectionDto.serializer()), sections),
    ugTabId = ugTabId,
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
