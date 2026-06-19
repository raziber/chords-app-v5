package com.raziber.chordsapp.data.remote

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

private const val STANDARD_TUNING = "Standard"
private const val UG_STRING_ORDER = "treble_to_bass"

@Serializable
data class ChordShapeCatalogUpsertDto(
    @SerialName("chord_name") val chordName: String,
    @SerialName("normalized_chord_name") val normalizedChordName: String,
    val instrument: String,
    val tuning: String,
    @SerialName("tuning_key") val tuningKey: String,
    @SerialName("shape_key") val shapeKey: String,
    @SerialName("source_shape_id") val sourceShapeId: String? = null,
    @SerialName("string_order") val stringOrder: String = UG_STRING_ORDER,
    val frets: List<Int>,
    val fingers: List<Int> = emptyList(),
    @SerialName("base_fret") val baseFret: Int = 0,
    @SerialName("shape_type") val shapeType: String? = null,
    @SerialName("note_index") val noteIndex: Int? = null,
    val notes: List<Int> = emptyList(),
    @SerialName("list_capos") val listCapos: List<JsonElement> = emptyList(),
    @SerialName("base_display_note") val baseDisplayNote: String? = null,
    @SerialName("source_song_id") val sourceSongId: String? = null,
    @SerialName("source_url") val sourceUrl: String? = null,
)

@Serializable
data class ChordShapeCatalogDto(
    val id: String,
    @SerialName("chord_name") val chordName: String,
    @SerialName("normalized_chord_name") val normalizedChordName: String,
    val instrument: String,
    val tuning: String,
    @SerialName("tuning_key") val tuningKey: String,
    @SerialName("shape_key") val shapeKey: String,
    @SerialName("source_shape_id") val sourceShapeId: String? = null,
    @SerialName("string_order") val stringOrder: String = UG_STRING_ORDER,
    val frets: List<Int> = emptyList(),
    val fingers: List<Int> = emptyList(),
    @SerialName("base_fret") val baseFret: Int = 0,
    @SerialName("shape_type") val shapeType: String? = null,
    @SerialName("note_index") val noteIndex: Int? = null,
    val notes: List<Int> = emptyList(),
    @SerialName("list_capos") val listCapos: List<JsonElement> = emptyList(),
    @SerialName("base_display_note") val baseDisplayNote: String? = null,
    @SerialName("source_song_id") val sourceSongId: String? = null,
    @SerialName("source_url") val sourceUrl: String? = null,
    @SerialName("seen_count") val seenCount: Int = 0,
)

fun ChordShapeCatalogDto.toChordShapeDto(): ChordShapeDto = ChordShapeDto(
    id = sourceShapeId.orEmpty(),
    frets = frets,
    fingers = fingers,
    fret = baseFret,
    type = shapeType.orEmpty(),
    noteIndex = noteIndex,
    notes = notes,
    listCapos = listCapos,
    baseDisplayNote = baseDisplayNote.orEmpty(),
)

fun ParsedSongDto.toChordShapeCatalogRows(
    fallbackSourceUrl: String? = null,
): List<ChordShapeCatalogUpsertDto> {
    val sourceUrl = sourceUrl.ifBlank { fallbackSourceUrl.orEmpty() }
    val instrument = inferChordCatalogInstrument(sourceUrl)
    val tuningName = normalizeChordCatalogTuningName(tuning)
    val tuningKey = normalizeChordCatalogKey(tuningName)
    val sourceSongId = id?.takeIf { it.isUuidLike() }

    return chordShapes
        .flatMap { (chordName, shapes) ->
            val cleanedName = chordName.trim()
            if (cleanedName.isBlank()) return@flatMap emptyList()
            val normalizedChordName = normalizeChordCatalogName(cleanedName)
            shapes
                .filter { it.frets.isNotEmpty() }
                .map { shape ->
                    ChordShapeCatalogUpsertDto(
                        chordName = cleanedName,
                        normalizedChordName = normalizedChordName,
                        instrument = instrument,
                        tuning = tuningName,
                        tuningKey = tuningKey,
                        shapeKey = shape.catalogShapeKey(),
                        sourceShapeId = shape.id.takeIf { it.isNotBlank() },
                        stringOrder = UG_STRING_ORDER,
                        frets = shape.frets,
                        fingers = shape.fingers,
                        baseFret = shape.fret,
                        shapeType = shape.type.takeIf { it.isNotBlank() },
                        noteIndex = shape.noteIndex,
                        notes = shape.notes,
                        listCapos = shape.listCapos,
                        baseDisplayNote = shape.baseDisplayNote.takeIf { it.isNotBlank() },
                        sourceSongId = sourceSongId,
                        sourceUrl = sourceUrl.takeIf { it.isNotBlank() },
                    )
                }
        }
        .distinctBy { row ->
            listOf(row.normalizedChordName, row.instrument, row.tuningKey, row.shapeKey)
        }
}

fun normalizeChordCatalogTuningName(value: String?): String =
    value?.trim()?.takeIf { it.isNotEmpty() } ?: STANDARD_TUNING

fun normalizeChordCatalogKey(value: String): String =
    value.trim().lowercase().replace(Regex("\\s+"), " ")

fun normalizeChordCatalogName(value: String): String =
    value.trim().replace(Regex("\\s+"), "").lowercase()

private fun ChordShapeDto.catalogShapeKey(): String =
    listOf(
        frets.joinToString(","),
        fingers.joinToString(","),
        fret.toString(),
        type,
        noteIndex?.toString().orEmpty(),
        notes.joinToString(","),
    ).joinToString("|")

fun inferChordCatalogInstrument(sourceUrl: String): String {
    val lower = sourceUrl.lowercase()
    return when {
        lower.contains("-ukulele-") || lower.contains("/ukulele") -> "ukulele"
        lower.contains("-bass-") || lower.contains("-bass-tabs-") || lower.contains("/bass") -> "bass"
        lower.isBlank() -> "unknown"
        else -> "guitar"
    }
}

private fun String.isUuidLike(): Boolean =
    matches(Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"))
