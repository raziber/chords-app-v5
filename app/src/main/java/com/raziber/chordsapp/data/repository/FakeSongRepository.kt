package com.raziber.chordsapp.data.repository

import com.raziber.chordsapp.data.local.SongDao
import com.raziber.chordsapp.data.local.toDomain
import com.raziber.chordsapp.data.local.toEntity
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.repository.SongRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class FakeSongRepository @Inject constructor(
    private val songDao: SongDao
) : SongRepository {

    override fun observeSongs(): Flow<List<Song>> =
        songDao.observeSongs().map { songs -> songs.map { it.toDomain() } }

    override suspend fun getSong(songId: String): Song? = songDao.getSongById(songId)?.toDomain()

    override suspend fun seedSongsIfEmpty() {
        if (songDao.countSongs() > 0) return

        val songs = listOf(
            Song(
                id = "1",
                title = "Wonderwall",
                artist = "Oasis",
                rawContent = "[Em7]Today is gonna be the day...",
                metadata = "Capo 2"
            ),
            Song(
                id = "2",
                title = "Let It Be",
                artist = "The Beatles",
                rawContent = "[C]When I find myself in times of trouble...",
                metadata = null
            )
        )
        songDao.insertAll(songs.map(Song::toEntity))
    }
}
