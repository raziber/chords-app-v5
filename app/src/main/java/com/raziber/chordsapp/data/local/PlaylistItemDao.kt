package com.raziber.chordsapp.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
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

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: PlaylistItemEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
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
}
