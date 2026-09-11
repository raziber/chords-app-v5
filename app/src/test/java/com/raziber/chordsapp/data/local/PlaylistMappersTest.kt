package com.raziber.chordsapp.data.local

import com.raziber.chordsapp.data.remote.PlaylistDto
import org.junit.Assert.assertEquals
import org.junit.Test

class PlaylistMappersTest {

    @Test
    fun `legacy PostgreSQL timestamp is accepted when restoring a playlist`() {
        val playlist = PlaylistDto(
            id = "liked",
            userId = "google-user",
            name = "Liked Songs",
            kind = "liked",
            createdAt = "2026-06-12 07:13:33.854046+00",
            updatedAt = "2026-06-12 07:13:33.854046+00",
        )

        val entity = playlist.toEntity()

        assertEquals(1_781_248_413_854L, entity.createdAt)
        assertEquals(entity.createdAt, entity.updatedAt)
    }
}
