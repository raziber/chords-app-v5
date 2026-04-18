package com.raziber.chordsapp.data.local

import com.raziber.chordsapp.domain.model.Song
import org.junit.Assert.assertEquals
import org.junit.Test

class SongMappersTest {

    @Test
    fun `toEntity maps all fields`() {
        val song = Song(
            id = "song-1",
            title = "Song Title",
            artist = "Artist",
            rawContent = "[C]hello",
            metadata = "Capo 1"
        )

        val entity = song.toEntity()

        assertEquals(song.id, entity.id)
        assertEquals(song.title, entity.title)
        assertEquals(song.artist, entity.artist)
        assertEquals(song.rawContent, entity.rawContent)
        assertEquals(song.metadata, entity.metadata)
    }

    @Test
    fun `toDomain maps all fields`() {
        val entity = SongEntity(
            id = "song-2",
            title = "Another Song",
            artist = "Another Artist",
            rawContent = "[G]world",
            metadata = null
        )

        val song = entity.toDomain()

        assertEquals(entity.id, song.id)
        assertEquals(entity.title, song.title)
        assertEquals(entity.artist, song.artist)
        assertEquals(entity.rawContent, song.rawContent)
        assertEquals(entity.metadata, song.metadata)
    }
}
