package com.raziber.chordsapp.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface SongDao {
    @Query("SELECT * FROM songs ORDER BY title ASC")
    fun observeSongs(): Flow<List<SongEntity>>

    @Query("SELECT * FROM songs WHERE id = :songId LIMIT 1")
    suspend fun getSongById(songId: String): SongEntity?

    @Query("SELECT * FROM songs WHERE source_url = :sourceUrl LIMIT 1")
    suspend fun getBySourceUrl(sourceUrl: String): SongEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(songs: List<SongEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(song: SongEntity)

    @Query(
        """
        SELECT s.source_url FROM songs s
        INNER JOIN playlist_items pi ON pi.songId = s.id
        WHERE pi.playlistId = :likedPlaylistId
        """
    )
    fun observeLikedSourceUrls(likedPlaylistId: String): Flow<List<String>>

    @Query(
        """
        SELECT pi.playlistId
        FROM playlist_items pi
        INNER JOIN songs s ON s.id = pi.songId
        WHERE s.source_url = :sourceUrl
        """
    )
    fun observePlaylistIdsForSourceUrl(sourceUrl: String): Flow<List<String>>

    @Query("DELETE FROM songs")
    suspend fun deleteAll()
}
