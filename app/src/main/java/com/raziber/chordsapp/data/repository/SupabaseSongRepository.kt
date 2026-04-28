package com.raziber.chordsapp.data.repository

import android.util.Log
import com.raziber.chordsapp.data.auth.SupabaseClientProvider
import com.raziber.chordsapp.data.local.SongDao
import com.raziber.chordsapp.data.local.toDomain
import com.raziber.chordsapp.data.local.toEntity
import com.raziber.chordsapp.data.remote.GetSongResponse
import com.raziber.chordsapp.data.remote.ParsedSongDto
import com.raziber.chordsapp.data.remote.SearchResponse
import com.raziber.chordsapp.data.remote.SongDto
import com.raziber.chordsapp.data.remote.UgScrapedResult
import com.raziber.chordsapp.data.remote.UgSearchPage
import com.raziber.chordsapp.data.remote.UgWebViewFetcher
import com.raziber.chordsapp.data.remote.toDomain
import com.raziber.chordsapp.data.remote.toEntity
import com.raziber.chordsapp.domain.model.SearchPage
import com.raziber.chordsapp.domain.model.SearchResult
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.repository.SongRepository
import io.github.jan.supabase.functions.functions
import io.github.jan.supabase.gotrue.auth
import io.github.jan.supabase.postgrest.from
import io.ktor.client.call.body
import io.ktor.client.statement.bodyAsText
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class SupabaseSongRepository @Inject constructor(
    private val songDao: SongDao,
    private val supabaseClientProvider: SupabaseClientProvider,
    private val ugWebViewFetcher: UgWebViewFetcher
) : SongRepository {

    private val client get() = supabaseClientProvider.client

    override fun observeSongs(): Flow<List<Song>> =
        songDao.observeSongs().map { songs -> songs.map { it.toDomain() } }

    override suspend fun getSong(songId: String): Song? =
        songDao.getSongById(songId)?.toDomain()

    override suspend fun saveSong(song: Song) {
        val userId = client.auth.currentUserOrNull()?.id ?: return
        val dto = SongDto(
            id = song.id,
            title = song.title,
            artist = song.artist,
            rawContent = song.rawContent,
            userId = userId
        )
        client.from("songs").upsert(dto)
        songDao.insertAll(listOf(song.toEntity()))
    }

    override suspend fun seedSongsIfEmpty() {
        client.auth.currentUserOrNull()?.id ?: return
        val remote = client.from("songs").select().decodeList<SongDto>()
        songDao.deleteAll()
        if (remote.isNotEmpty()) songDao.insertAll(remote.map { it.toEntity() })
    }

    override fun searchSongs(query: String, page: Int): Flow<SearchPage> = flow {
        if (page > 1) {
            emit(invokeUgSearch(query, page))
            return@flow
        }
        coroutineScope {
            val ugDeferred = async { runCatching { invokeUgSearch(query, page) } }
            val dbResults = invokeDbSearch(query).results
            // Emit DB rows immediately so the UI doesn't wait for the slow UG leg.
            emit(SearchPage(results = dbResults, hasMore = false))

            val ugPage = ugDeferred.await().getOrElse {
                Log.w("SongRepository", "UG search failed: ${it.message}")
                return@coroutineScope
            }
            Log.d("SongRepository", "UG page returned: results=${ugPage.results.size} hasMore=${ugPage.hasMore}")
            emit(mergeDbAndUg(dbResults, ugPage))
        }
    }

    private suspend fun invokeDbSearch(query: String): SearchPage {
        val response = client.functions.invoke(
            function = "search-songs",
            body = buildJsonObject {
                put("query", query)
                put("page", 1)
                put("mode", "db")
            }
        )
        val sr = response.body<SearchResponse>()
        return SearchPage(results = sr.results.map { it.toDomain() }, hasMore = sr.hasMore)
    }

    private suspend fun invokeUgSearch(query: String, page: Int): SearchPage {
        // UG search is fully client-side now: WebView loads the page (passing CF), JS
        // extractor reads the rendered DOM. Bypasses the edge function entirely for UG.
        val encodedQuery = java.net.URLEncoder.encode(query, "UTF-8")
        val url = "https://www.ultimate-guitar.com/search.php?page=$page&value=$encodedQuery&search_type=title"
        val ugPage = ugWebViewFetcher.fetchSearchResults(url) ?: return SearchPage(emptyList(), false)
        return toSearchPage(ugPage)
    }

    private fun toSearchPage(ug: UgSearchPage): SearchPage {
        // UG's data-tab-id is per-transcription, not per-song, so the same song appears
        // multiple times (different uploaders). Group by URL slug — /tab/<artist>/<title>
        // is identical across transcriptions of the same song — and keep the top-voted.
        val collapsed = ug.results
            .filter { keepableUgResult(it) }
            .groupBy { ugSongKey(it.tabUrl) }
            .values
            .map { group -> group.maxByOrNull { it.votes } ?: group.first() }
        val results = collapsed.map { r ->
            SearchResult(
                id = r.songId.toString(),
                title = r.songName,
                artist = r.artistName,
                type = r.type,
                rating = r.rating.toFloat(),
                votes = r.votes,
                tabUrl = r.tabUrl,
                contentVersion = null
            )
        }
        return SearchPage(results = results, hasMore = ug.hasMore)
    }

    private fun keepableUgResult(r: UgScrapedResult): Boolean =
        r.type != "Official" &&
            r.type != "Pro" &&
            !r.tabUrl.startsWith("https://www.ultimate-guitar.com/pro")

    private fun ugSongKey(tabUrl: String): String {
        // /tab/<artist-slug>/<title-slug>-<typename>-<tabId>  →  /tab/<artist-slug>/<title-slug>
        val path = tabUrl.substringBefore('?').substringBefore('#')
        val withoutId = path.replace(Regex("-\\d+$"), "")
        return withoutId.replace(
            Regex("-(?:chords|tab|tabs|bass|ukulele|official|tab-pro|pro|guitar-pro|power|drums|video)$"),
            ""
        )
    }

    private fun mergeDbAndUg(dbResults: List<SearchResult>, ugPage: SearchPage): SearchPage {
        val ugByUrl = ugPage.results.associateBy { it.tabUrl }
        val enrichedDb = dbResults.map { db ->
            val ug = if (db.tabUrl.isNotBlank()) ugByUrl[db.tabUrl] else null
            if (ug == null) db
            else db.copy(
                rating = if (db.rating == 0f) ug.rating else db.rating,
                votes = if (db.votes <= 0) ug.votes else db.votes
            )
        }
        val savedUrls = dbResults.mapNotNull { it.tabUrl.ifBlank { null } }.toSet()
        val newUg = ugPage.results.filterNot { it.tabUrl in savedUrls }
        return SearchPage(results = enrichedDb + newUg, hasMore = ugPage.hasMore)
    }

    override suspend fun getTabSong(tabUrl: String, votes: Int): ParsedSongDto {
        val html = fetchUGHtml(tabUrl)
        val response = client.functions.invoke(
            function = "get-song",
            body = buildJsonObject {
                put("tab_url", tabUrl)
                put("votes", votes)
                if (html != null) put("html", html)
            }
        )
        return json.decodeFromString<GetSongResponse>(response.bodyAsText()).song
    }

    // Cloudflare blocks plain HttpURLConnection / OkHttp on UG (TLS/HTTP fingerprinting).
    // Route through a hidden WebView that runs the JS challenge and persists cf_clearance.
    private suspend fun fetchUGHtml(url: String): String? {
        val html = ugWebViewFetcher.fetchHtml(url)
        if (html == null) {
            Log.w("SongRepository", "UG WebView fetch returned null for $url")
        }
        return html
    }

    companion object {
        private val json = Json { ignoreUnknownKeys = true }
    }
}
