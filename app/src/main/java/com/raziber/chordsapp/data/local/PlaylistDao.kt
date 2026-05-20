package com.raziber.chordsapp.data.local

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface PlaylistDao {
    @Query("SELECT * FROM playlists WHERE userId = :userId ORDER BY updatedAt DESC")
    fun observePlaylistsForUser(userId: String): Flow<List<PlaylistEntity>>

    @Query("SELECT id FROM playlists WHERE userId = :userId")
    suspend fun getIdsForUser(userId: String): List<String>

    @Query("SELECT * FROM playlists WHERE id = :id LIMIT 1")
    suspend fun getById(id: String): PlaylistEntity?

    @Query("SELECT * FROM playlists WHERE id = :id LIMIT 1")
    fun observeById(id: String): Flow<PlaylistEntity?>

    @Query("SELECT * FROM playlists WHERE userId = :userId AND kind = 'liked' LIMIT 1")
    suspend fun getLikedFor(userId: String): PlaylistEntity?

    // @Upsert (true SQLite ON CONFLICT DO UPDATE) instead of @Insert(REPLACE)
    // so updating an existing playlist row doesn't DELETE+INSERT and cascade
    // its child playlist_items away in between.
    @Upsert
    suspend fun upsertAll(playlists: List<PlaylistEntity>)

    @Upsert
    suspend fun upsert(playlist: PlaylistEntity)

    @Query("DELETE FROM playlists WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM playlists")
    suspend fun deleteAll()
}
