package com.raziber.chordsapp.data.remote

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class GetSongResponse(
    val song: ParsedSongDto
)

@Serializable
data class ParsedSongDto(
    val id: String? = null,
    @SerialName("ug_tab_id") val ugTabId: String? = null,
    val title: String,
    val artist: String,
    val tonality: String? = null,
    val capo: Int? = null,
    val tuning: String? = null,
    val difficulty: String? = null,
    val sections: List<SectionDto>,
    @SerialName("chord_shapes") val chordShapes: Map<String, List<ChordShapeDto>> = emptyMap(),
    @SerialName("raw_content") val rawContent: String = "",
    @SerialName("source_url") val sourceUrl: String = "",
    // Extended metadata.
    // null = fetched but not available on this page.
    // Missing from old rows = field pre-dates this schema version.
    val bpm: Int? = null,
    @SerialName("album_cover_url") val albumCoverUrl: String? = null,
    @SerialName("artist_cover_url") val artistCoverUrl: String? = null,
    val strummings: List<StrummingDto> = emptyList(),
    val versions: List<TabVersionDto> = emptyList(),
    val stats: SongStatsDto? = null,
    val votes: Int = 0
)

@Serializable
data class SectionDto(
    val name: String,
    val lines: List<SongLineDto>
)

@Serializable
sealed class SongLineDto

@Serializable
@SerialName("chords")
data class ChordLineDto(val chords: List<ChordPositionDto>) : SongLineDto()

@Serializable
@SerialName("lyrics")
data class LyricsLineDto(val text: String) : SongLineDto()

@Serializable
@SerialName("tab")
data class TabBlockDto(val lines: List<String>) : SongLineDto()

@Serializable
@SerialName("empty")
object EmptyLineDto : SongLineDto()

@Serializable
data class ChordPositionDto(
    val chord: String,
    val position: Int
)

@Serializable
data class ChordShapeDto(
    val id: String = "",
    val frets: List<Int> = emptyList(),
    val fingers: List<Int> = emptyList(),
    val fret: Int = 0,
    val type: String = "",
    @SerialName("note_index") val noteIndex: Int? = null,
    val notes: List<Int> = emptyList(),
    @SerialName("list_capos") val listCapos: List<JsonElement> = emptyList(),
    @SerialName("base_display_note") val baseDisplayNote: String = ""
)

@Serializable
data class StrummingDto(
    val part: String = "",
    val denominator: Int = 16,
    val bpm: Int = 0,
    @SerialName("is_triplet") val isTriplet: Boolean = false,
    val measures: List<Int> = emptyList()
)

@Serializable
data class TabVersionDto(
    val id: Long = 0,
    @SerialName("song_name") val songName: String = "",
    @SerialName("artist_name") val artistName: String = "",
    val type: String = "",
    val part: String = "",
    val version: Int = 0,
    val votes: Int = 0,
    val rating: Float = 0f,
    val difficulty: String? = null,
    @SerialName("tonality_name") val tonalityName: String? = null,
    @SerialName("tab_url") val tabUrl: String = "",
    @SerialName("album_cover_url") val albumCoverUrl: String? = null
)

@Serializable
data class SongStatsDto(
    @SerialName("view_total") val viewTotal: Long = 0,
    @SerialName("favorites_count") val favoritesCount: Int = 0
)
