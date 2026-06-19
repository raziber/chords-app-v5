package com.raziber.chordsapp.domain.music

enum class NoteSpelling {
    SHARPS,
    FLATS,
}

object ChordTransposer {
    private val sharpNotes = listOf("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
    private val flatNotes = listOf("C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B")
    private val noteIndexes = mapOf(
        "C" to 0,
        "B#" to 0,
        "C#" to 1,
        "Db" to 1,
        "D" to 2,
        "D#" to 3,
        "Eb" to 3,
        "E" to 4,
        "Fb" to 4,
        "E#" to 5,
        "F" to 5,
        "F#" to 6,
        "Gb" to 6,
        "G" to 7,
        "G#" to 8,
        "Ab" to 8,
        "A" to 9,
        "A#" to 10,
        "Bb" to 10,
        "B" to 11,
        "Cb" to 11,
    )
    private val chordTagRegex = Regex("""\[ch](.*?)\[/ch]""", RegexOption.IGNORE_CASE)

    fun transposeChord(
        chord: String,
        semitones: Int,
        spelling: NoteSpelling? = null,
    ): String {
        val normalizedSteps = semitones.floorMod(12)
        if (chord.isBlank() || normalizedSteps == 0) return chord

        val firstNonWhitespace = chord.indexOfFirst { !it.isWhitespace() }
        if (firstNonWhitespace == -1) return chord
        val lastNonWhitespace = chord.indexOfLast { !it.isWhitespace() }

        val leading = chord.substring(0, firstNonWhitespace)
        val core = chord.substring(firstNonWhitespace, lastNonWhitespace + 1)
        val trailing = chord.substring(lastNonWhitespace + 1)

        return leading + transposeCoreChord(core, normalizedSteps, spelling) + trailing
    }

    fun formatChordTagLine(
        line: String,
        semitones: Int,
        spelling: NoteSpelling? = null,
    ): String = chordTagRegex.replace(line) { match ->
        transposeChord(match.groupValues[1], semitones, spelling)
    }

    fun hasChordTags(line: String): Boolean = chordTagRegex.containsMatchIn(line)

    fun transposeKey(
        key: String?,
        semitones: Int,
        spelling: NoteSpelling? = null,
    ): String? {
        if (key.isNullOrBlank()) return key
        return transposeChord(key, semitones, spelling ?: spellingForTransposedKey(key, semitones))
    }

    fun spellingForTransposedKey(key: String?, semitones: Int): NoteSpelling? {
        if (key.isNullOrBlank()) return null
        val parsed = parseNotePrefix(key.trim()) ?: return null
        if (parsed.accidental == "b") return NoteSpelling.FLATS
        if (parsed.accidental == "#") return NoteSpelling.SHARPS

        val target = (parsed.pitchClass + semitones).floorMod(12)
        val minor = parsed.suffix.startsWith("m") &&
            !parsed.suffix.startsWith("maj", ignoreCase = true)

        if (target == 1 || target == 6) {
            return if (semitones < 0) NoteSpelling.FLATS else NoteSpelling.SHARPS
        }

        val flatKeyTonics = if (minor) {
            setOf(0, 2, 3, 5, 7, 8, 10)
        } else {
            setOf(3, 5, 8, 10)
        }
        return if (target in flatKeyTonics) NoteSpelling.FLATS else NoteSpelling.SHARPS
    }

    private fun transposeCoreChord(
        chord: String,
        semitones: Int,
        spelling: NoteSpelling?,
    ): String {
        val slashIndex = chord.indexOf('/')
        if (slashIndex == -1) {
            return transposeNotePrefix(chord, semitones, spelling) ?: chord
        }

        val root = chord.substring(0, slashIndex)
        val bass = chord.substring(slashIndex + 1)
        val transposedRoot = transposeNotePrefix(root, semitones, spelling) ?: return chord
        val transposedBass = transposeNotePrefix(bass, semitones, spelling) ?: bass
        return "$transposedRoot/$transposedBass"
    }

    private fun transposeNotePrefix(
        text: String,
        semitones: Int,
        spelling: NoteSpelling?,
    ): String? {
        val parsed = parseNotePrefix(text) ?: return null
        val target = (parsed.pitchClass + semitones).floorMod(12)
        val chosenSpelling = spelling ?: if (parsed.accidental == "b") NoteSpelling.FLATS else NoteSpelling.SHARPS
        val noteName = when (chosenSpelling) {
            NoteSpelling.SHARPS -> sharpNotes[target]
            NoteSpelling.FLATS -> flatNotes[target]
        }
        return noteName + parsed.suffix
    }

    private fun parseNotePrefix(text: String): ParsedNotePrefix? {
        if (text.isEmpty()) return null
        val letter = text[0].uppercaseChar()
        if (letter !in 'A'..'G') return null

        var consumed = 1
        val accidental = if (text.length > 1 && (text[1] == '#' || text[1] == 'b')) {
            consumed = 2
            text[1].toString()
        } else {
            ""
        }
        val noteName = letter.toString() + accidental
        val pitchClass = noteIndexes[noteName] ?: return null
        return ParsedNotePrefix(
            pitchClass = pitchClass,
            accidental = accidental,
            suffix = text.substring(consumed),
        )
    }
}

private data class ParsedNotePrefix(
    val pitchClass: Int,
    val accidental: String,
    val suffix: String,
)

private fun Int.floorMod(modulus: Int): Int = ((this % modulus) + modulus) % modulus
