package com.raziber.chordsapp.data.remote

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Normalizes the app's acquired UG page snapshot into the backend ingestion contract.
 * It deliberately knows nothing about WebView/UI, so another source can call it too.
 */
@Singleton
class UgSongIngestor @Inject constructor(
    private val api: AwsApiClient,
    private val source: UgSource,
) {
    suspend fun ingest(sourceUrl: String, votes: Int): ParsedSongDto {
        // A cached backend row is sufficient and avoids opening a WebView just to discover it.
        // 409/422 are the documented "snapshot required" responses for cache miss/staleness.
        try {
            return submit(sourceUrl, votes, null)
        } catch (error: AwsApiException) {
            if (error.statusCode !in CACHE_MISS_STATUSES) throw error
        }
        return submit(sourceUrl, votes, source.fetchTabPageData(sourceUrl))
    }

    private suspend fun submit(sourceUrl: String, votes: Int, pageData: String?): ParsedSongDto =
        api.post<IngestSongRequest, GetSongResponse>("songs/ingest", IngestSongRequest(sourceUrl, votes, pageData)).song

    private companion object {
        val CACHE_MISS_STATUSES = setOf(409, 422)
    }
}

@Serializable
data class IngestSongRequest(
    @SerialName("tab_url") val tabUrl: String,
    val votes: Int = 0,
    @SerialName("page_data") val pageData: String? = null,
)
