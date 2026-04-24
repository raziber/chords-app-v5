package com.raziber.chordsapp.data.remote

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class GetSongResponse(
    val song: ParsedSongDto
)

@Serializable
data class ParsedSongDto(
    val id: String? = null,
    val title: String,
    val artist: String,
    val tonality: String? = null,
    val capo: Int? = null,
    val tuning: String? = null,
    val difficulty: String? = null,
    val sections: List<SectionDto>,
    @SerialName("chord_shapes") val chordShapes: Map<String, List<ChordShapeDto>> = emptyMap(),
    @SerialName("raw_content") val rawContent: String = "",
    @SerialName("source_url") val sourceUrl: String = ""
)

@Serializable
data class SectionDto(
    val name: String,
    val lines: List<SongLineDto>
)

// Discriminated by "type" field — matches the edge function output exactly.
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
    val frets: List<Int> = emptyList(),
    val fingers: List<Int> = emptyList(),
    val fret: Int = 0,
    val type: String = ""
)
