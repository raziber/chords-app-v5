package com.raziber.chordsapp.data.remote

import com.raziber.chordsapp.data.local.SongEntity
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

@Serializable
data class SongDto(
    val id: String,
    val title: String,
    val artist: String,
    @SerialName("raw_content") val rawContent: String? = null,
    @SerialName("parsed_content") val parsedContent: JsonElement? = null,
    @SerialName("ug_tab_id") val ugTabId: String? = null,
    val tonality: String? = null,
    val capo: Int? = null,
    val difficulty: String? = null,
    val tuning: String? = null,
    val bpm: Int? = null,
    @SerialName("album_cover_url") val albumCoverUrl: String? = null,
    @SerialName("artist_cover_url") val artistCoverUrl: String? = null,
    val votes: Int? = null,
    @SerialName("chord_shapes") val chordShapes: JsonElement? = null,
    @SerialName("other_versions") val otherVersions: JsonElement? = null,
    @SerialName("song_stats") val songStats: JsonElement? = null,
    @SerialName("source_url") val sourceUrl: String,
    @SerialName("content_version") val contentVersion: Int? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

private val songDtoJson = Json { ignoreUnknownKeys = true; encodeDefaults = true }

fun SongDto.toEntity(): SongEntity = SongEntity(
    id = id,
    title = title,
    artist = artist,
    rawContent = rawContent,
    parsedContent = parsedContent?.let { songDtoJson.encodeToString(JsonElement.serializer(), it) },
    ugTabId = ugTabId,
    tonality = tonality,
    capo = capo,
    difficulty = difficulty,
    tuning = tuning,
    bpm = bpm,
    albumCoverUrl = albumCoverUrl,
    artistCoverUrl = artistCoverUrl,
    votes = votes,
    chordShapes = chordShapes?.let { songDtoJson.encodeToString(JsonElement.serializer(), it) },
    otherVersions = otherVersions?.let { songDtoJson.encodeToString(JsonElement.serializer(), it) },
    songStats = songStats?.let { songDtoJson.encodeToString(JsonElement.serializer(), it) },
    sourceUrl = sourceUrl,
    contentVersion = contentVersion,
    createdAt = null,
)

fun SongEntity.toDto(): SongDto = SongDto(
    id = id,
    title = title,
    artist = artist,
    rawContent = rawContent,
    parsedContent = parsedContent?.let { songDtoJson.parseToJsonElement(it) },
    ugTabId = ugTabId,
    tonality = tonality,
    capo = capo,
    difficulty = difficulty,
    tuning = tuning,
    bpm = bpm,
    albumCoverUrl = albumCoverUrl,
    artistCoverUrl = artistCoverUrl,
    votes = votes,
    chordShapes = chordShapes?.let { songDtoJson.parseToJsonElement(it) },
    otherVersions = otherVersions?.let { songDtoJson.parseToJsonElement(it) },
    songStats = songStats?.let { songDtoJson.parseToJsonElement(it) },
    sourceUrl = sourceUrl,
    contentVersion = contentVersion,
    createdAt = null,
)

// Upsert payload omits id so an ON CONFLICT (source_url) DO UPDATE doesn't try to
// rewrite the existing row's primary key — that would break the
// song_strummings.song_id FK. Let the DB keep its existing id (or generate a fresh
// one when inserting) and read it back from the response.
@Serializable
data class SongUpsertDto(
    val title: String,
    val artist: String,
    @SerialName("raw_content") val rawContent: String? = null,
    @SerialName("parsed_content") val parsedContent: JsonElement? = null,
    @SerialName("ug_tab_id") val ugTabId: String? = null,
    val tonality: String? = null,
    val capo: Int? = null,
    val difficulty: String? = null,
    val tuning: String? = null,
    val bpm: Int? = null,
    @SerialName("album_cover_url") val albumCoverUrl: String? = null,
    @SerialName("artist_cover_url") val artistCoverUrl: String? = null,
    val votes: Int? = null,
    @SerialName("chord_shapes") val chordShapes: JsonElement? = null,
    @SerialName("other_versions") val otherVersions: JsonElement? = null,
    @SerialName("song_stats") val songStats: JsonElement? = null,
    @SerialName("source_url") val sourceUrl: String,
    @SerialName("content_version") val contentVersion: Int? = null,
)

fun SongEntity.toUpsertDto(): SongUpsertDto = SongUpsertDto(
    title = title,
    artist = artist,
    rawContent = rawContent,
    parsedContent = parsedContent?.let { songDtoJson.parseToJsonElement(it) },
    ugTabId = ugTabId,
    tonality = tonality,
    capo = capo,
    difficulty = difficulty,
    tuning = tuning,
    bpm = bpm,
    albumCoverUrl = albumCoverUrl,
    artistCoverUrl = artistCoverUrl,
    votes = votes,
    chordShapes = chordShapes?.let { songDtoJson.parseToJsonElement(it) },
    otherVersions = otherVersions?.let { songDtoJson.parseToJsonElement(it) },
    songStats = songStats?.let { songDtoJson.parseToJsonElement(it) },
    sourceUrl = sourceUrl,
    contentVersion = contentVersion,
)
