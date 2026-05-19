package com.raziber.chordsapp.data.local

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "playlists",
    indices = [Index(value = ["userId", "updatedAt"])]
)
data class PlaylistEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val name: String,
    val kind: String,
    val createdAt: Long,
    val updatedAt: Long
)
