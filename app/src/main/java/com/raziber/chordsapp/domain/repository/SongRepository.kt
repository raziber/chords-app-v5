package com.raziber.chordsapp.domain.repository

import com.raziber.chordsapp.domain.model.Song
import kotlinx.coroutines.flow.Flow

interface SongRepository {
    fun observeSongs(): Flow<List<Song>>
    suspend fun getSong(songId: String): Song?
    suspend fun saveSong(song: Song)
    suspend fun seedSongsIfEmpty()
}
