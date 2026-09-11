package com.raziber.chordsapp.data.remote

import com.raziber.chordsapp.domain.model.SearchResult
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class SearchResultDto(
    val id: String,
    val title: String,
    val artist: String,
    val type: String,
    val rating: Float = 0f,
    val votes: Int = 0,
    @SerialName("tab_url") val tabUrl: String,
    @SerialName("content_version") val contentVersion: Int? = null,
    @SerialName("album_cover_url") val albumCoverUrl: String? = null,
    @SerialName("artist_cover_url") val artistCoverUrl: String? = null,
)

@Serializable
data class SearchResponse(
    val results: List<SearchResultDto> = emptyList(),
    @SerialName("hasMore") val hasMore: Boolean = true
)

fun SearchResultDto.toDomain() = SearchResult(
    id = id,
    title = title,
    artist = artist,
    type = type,
    rating = rating,
    votes = votes,
    tabUrl = tabUrl,
    contentVersion = contentVersion,
    albumCoverUrl = albumCoverUrl,
    artistCoverUrl = artistCoverUrl,
)
