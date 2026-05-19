package com.raziber.chordsapp.data.local

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "songs",
    indices = [Index(value = ["source_url"], unique = true)]
)
data class SongEntity(
    @PrimaryKey val id: String,
    val title: String,
    val artist: String,
    val rawContent: String?,
    val parsedContent: String?,
    val ugTabId: String?,
    val tonality: String?,
    val capo: Int?,
    val difficulty: String?,
    val tuning: String?,
    val bpm: Int?,
    val albumCoverUrl: String?,
    val artistCoverUrl: String?,
    val votes: Int?,
    val chordShapes: String?,
    val otherVersions: String?,
    val songStats: String?,
    @ColumnInfo(name = "source_url") val sourceUrl: String,
    val contentVersion: Int?,
    val createdAt: Long?
)
