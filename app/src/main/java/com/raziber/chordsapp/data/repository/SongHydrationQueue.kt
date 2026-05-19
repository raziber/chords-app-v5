package com.raziber.chordsapp.data.repository

import android.util.Log
import com.raziber.chordsapp.domain.repository.SongRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class SongHydrationQueue @Inject constructor(
    private val songRepository: SongRepository
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val semaphore = Semaphore(4)
    private val inFlight = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

    fun enqueue(sourceUrl: String) {
        if (!inFlight.add(sourceUrl)) return
        scope.launch {
            try {
                semaphore.withPermit {
                    runCatching { songRepository.hydrateFromUg(sourceUrl) }
                        .onFailure { Log.w(TAG, "hydrate failed for $sourceUrl: ${it.message}") }
                }
            } finally {
                inFlight.remove(sourceUrl)
            }
        }
    }

    private companion object { const val TAG = "SongHydrationQueue" }
}
