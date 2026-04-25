package com.raziber.chordsapp.domain.repository

import com.raziber.chordsapp.data.remote.ParsedSongDto
import com.raziber.chordsapp.domain.model.SearchPage
import com.raziber.chordsapp.domain.model.SearchResult
import com.raziber.chordsapp.domain.model.Song
import kotlinx.coroutines.flow.Flow

interface SongRepository {
    fun observeSongs(): Flow<List<Song>>
    suspend fun getSong(songId: String): Song?
    suspend fun saveSong(song: Song)
    suspend fun seedSongsIfEmpty()
    suspend fun searchSongs(query: String, page: Int = 1): SearchPage
    suspend fun getTabSong(tabUrl: String, votes: Int = 0): ParsedSongDto
}
