package com.raziber.chordsapp.data.local

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface PlaylistItemDao {
    @Query(
        """
        SELECT s.* FROM songs s
        INNER JOIN playlist_items pi ON pi.songId = s.id
        WHERE pi.playlistId = :playlistId
        ORDER BY pi.addedAt DESC
        """
    )
    fun observeItems(playlistId: String): Flow<List<SongEntity>>

    @Upsert
    suspend fun upsert(item: PlaylistItemEntity)

    @Upsert
    suspend fun upsertAll(items: List<PlaylistItemEntity>)

    @Query("DELETE FROM playlist_items WHERE playlistId = :playlistId AND songId = :songId")
    suspend fun delete(playlistId: String, songId: String)

    @Query("DELETE FROM playlist_items WHERE playlistId = :playlistId")
    suspend fun deleteForPlaylist(playlistId: String)

    @Query("DELETE FROM playlist_items")
    suspend fun deleteAll()

    @Query("SELECT COUNT(*) FROM playlist_items WHERE playlistId = :playlistId")
    suspend fun countForPlaylist(playlistId: String): Int

    @Query("SELECT EXISTS(SELECT 1 FROM playlist_items WHERE playlistId = :playlistId AND songId = :songId)")
    suspend fun isInPlaylist(playlistId: String, songId: String): Boolean

    // Atomic delete+upsert so a sync re-emits the items flow exactly once per
    // playlist instead of going through a brief 0-items state.
    @Transaction
    suspend fun replaceForPlaylist(playlistId: String, items: List<PlaylistItemEntity>) {
        deleteForPlaylist(playlistId)
        if (items.isNotEmpty()) upsertAll(items)
    }

    // Oldest-first so that once a playlist has 4 distinct covers, those four
    // are the earliest-added ones and stay stable as more songs are added.
    @Query(
        """
        SELECT pi.playlistId AS playlistId, s.albumCoverUrl AS albumCoverUrl, s.artistCoverUrl AS artistCoverUrl, pi.addedAt AS addedAt
        FROM playlist_items pi
        INNER JOIN songs s ON s.id = pi.songId
        WHERE pi.playlistId IN (SELECT id FROM playlists WHERE userId = :userId)
        ORDER BY pi.addedAt ASC
        """
    )
    fun observeLibraryCovers(userId: String): Flow<List<LibraryCoverRow>>

    @Query(
        """
        SELECT pi.playlistId AS playlistId, s.albumCoverUrl AS albumCoverUrl, s.artistCoverUrl AS artistCoverUrl, pi.addedAt AS addedAt
        FROM playlist_items pi
        INNER JOIN songs s ON s.id = pi.songId
        WHERE pi.playlistId = :playlistId
        ORDER BY pi.addedAt ASC
        """
    )
    fun observeCoversForPlaylist(playlistId: String): Flow<List<LibraryCoverRow>>

    @Query(
        """
        SELECT playlistId, COUNT(*) AS songCount
        FROM playlist_items
        WHERE playlistId IN (SELECT id FROM playlists WHERE userId = :userId)
        GROUP BY playlistId
        """
    )
    fun observeLibraryCounts(userId: String): Flow<List<LibraryCountRow>>
}
