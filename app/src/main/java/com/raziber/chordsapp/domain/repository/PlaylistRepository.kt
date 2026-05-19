package com.raziber.chordsapp.domain.repository

import com.raziber.chordsapp.domain.model.Playlist
import com.raziber.chordsapp.domain.model.PlaylistRow
import com.raziber.chordsapp.domain.model.Song
import kotlinx.coroutines.flow.Flow

interface PlaylistRepository {
    fun observePlaylists(): Flow<List<Playlist>>
    fun observePlaylist(playlistId: String): Flow<Playlist?>
    fun observePlaylistItems(playlistId: String): Flow<List<Song>>
    fun observeLibraryRows(): Flow<List<PlaylistRow>>
    fun observeLikedSourceUrls(): Flow<Set<String>>
    fun observeSongPlaylistMembership(sourceUrl: String): Flow<Set<String>>

    suspend fun createPlaylist(name: String): Playlist
    suspend fun renamePlaylist(id: String, name: String)
    suspend fun deletePlaylist(id: String)

    suspend fun addSongToPlaylist(playlistId: String, sourceUrl: String, title: String, artist: String)
    suspend fun removeSongFromPlaylist(playlistId: String, songId: String)
    suspend fun toggleLike(sourceUrl: String, title: String, artist: String)

    suspend fun syncFromRemote()
    suspend fun clearLocal()
}
