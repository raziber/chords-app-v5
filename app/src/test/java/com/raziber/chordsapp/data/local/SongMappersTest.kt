package com.raziber.chordsapp.data.local

import com.raziber.chordsapp.domain.model.Song
import org.junit.Assert.assertEquals
import org.junit.Test

class SongMappersTest {

    @Test
    fun `toEntity maps core fields`() {
        val song = Song(
            id = "song-1",
            title = "Song Title",
            artist = "Artist",
            sourceUrl = "https://example.com/1",
            rawContent = "[C]hello",
            capo = 1,
        )

        val entity = song.toEntity()

        assertEquals(song.id, entity.id)
        assertEquals(song.title, entity.title)
        assertEquals(song.artist, entity.artist)
        assertEquals(song.rawContent, entity.rawContent)
        assertEquals(song.sourceUrl, entity.sourceUrl)
        assertEquals(song.capo, entity.capo)
    }

    @Test
    fun `toDomain maps core fields`() {
        val entity = SongEntity(
            id = "song-2",
            title = "Another Song",
            artist = "Another Artist",
            rawContent = "[G]world",
            parsedContent = null,
            ugTabId = null,
            tonality = "G",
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
            sourceUrl = "https://example.com/2",
            contentVersion = null,
            createdAt = null
        )

        val song = entity.toDomain()

        assertEquals(entity.id, song.id)
        assertEquals(entity.title, song.title)
        assertEquals(entity.artist, song.artist)
        assertEquals(entity.rawContent, song.rawContent)
        assertEquals(entity.sourceUrl, song.sourceUrl)
        assertEquals(entity.tonality, song.tonality)
    }
}
