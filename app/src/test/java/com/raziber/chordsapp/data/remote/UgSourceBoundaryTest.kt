package com.raziber.chordsapp.data.remote

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

class UgSourceBoundaryTest {
    @Test fun `source adapter exposes page snapshots independently of the repository`() = runBlocking {
        val source = object : UgSource {
            override suspend fun fetchSearchResults(url: String, timeoutMs: Long) = null
            override suspend fun fetchTabPageData(url: String, timeoutMs: Long) = "{\"page\":\"snapshot\"}"
        }
        assertEquals("{\"page\":\"snapshot\"}", source.fetchTabPageData("https://example.test/tab"))
    }
}
