package com.raziber.chordsapp.data.remote

/** Source boundary shared by interactive Android acquisition and future ingestion workers. */
interface UgSource {
    suspend fun fetchSearchResults(url: String, timeoutMs: Long = 12_000): UgSearchPage?
    suspend fun fetchTabPageData(url: String, timeoutMs: Long = 12_000): String?
}
