package com.raziber.chordsapp.domain.repository

import com.raziber.chordsapp.data.remote.ChordShapeDto
import com.raziber.chordsapp.data.remote.ParsedSongDto
import com.raziber.chordsapp.domain.model.SearchPage
import com.raziber.chordsapp.domain.model.Song
import kotlinx.coroutines.flow.Flow

interface SongRepository {
    fun observeSongs(): Flow<List<Song>>
    suspend fun getSong(songId: String): Song?
    suspend fun getSongBySourceUrl(sourceUrl: String): Song?

    suspend fun upsertStub(sourceUrl: String, title: String, artist: String): Song

    suspend fun hydrateFromUg(sourceUrl: String)

    fun searchSongs(query: String, page: Int = 1): Flow<SearchPage>

    suspend fun getTabSong(tabUrl: String, votes: Int = 0): ParsedSongDto

    suspend fun getCatalogChordShapes(
        chordName: String,
        tuning: String?,
        sourceUrl: String,
    ): List<ChordShapeDto>

    // Reconstructs a ParsedSongDto from the local hydrated row, or null if the
    // song is a stub. Lets the SongScreen render the parsed view from cache
    // when opened by id (e.g. tap from a playlist) without re-fetching.
    suspend fun getCachedParsed(songId: String): ParsedSongDto?
}
