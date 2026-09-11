package com.raziber.chordsapp.data.repository

import android.util.Log
import com.raziber.chordsapp.data.local.SongDao
import com.raziber.chordsapp.data.local.toDomain
import com.raziber.chordsapp.data.remote.AwsApiClient
import com.raziber.chordsapp.data.remote.ChordShapeDto
import com.raziber.chordsapp.data.remote.GetSongResponse
import com.raziber.chordsapp.data.remote.ParsedSongDto
import com.raziber.chordsapp.data.remote.SearchResponse
import com.raziber.chordsapp.data.remote.SongDto
import com.raziber.chordsapp.data.remote.UgScrapedResult
import com.raziber.chordsapp.data.remote.UgSongIngestor
import com.raziber.chordsapp.data.remote.UgSource
import com.raziber.chordsapp.data.remote.toDomain
import com.raziber.chordsapp.data.remote.toEntity
import com.raziber.chordsapp.data.remote.toParsedDto
import com.raziber.chordsapp.data.remote.toSongEntity
import com.raziber.chordsapp.domain.model.SearchPage
import com.raziber.chordsapp.domain.model.SearchResult
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.model.dedupKey
import com.raziber.chordsapp.domain.repository.SongRepository
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.net.URLEncoder
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DynamoSongRepository @Inject constructor(
    private val songDao: SongDao,
    private val api: AwsApiClient,
    private val ugSource: UgSource,
    private val ingestor: UgSongIngestor,
) : SongRepository {
    override fun observeSongs(): Flow<List<Song>> = songDao.observeSongs().map { it.map { song -> song.toDomain() } }
    override suspend fun getSong(songId: String): Song? = songDao.getSongById(songId)?.toDomain()
    override suspend fun getSongBySourceUrl(sourceUrl: String): Song? = songDao.getBySourceUrl(sourceUrl)?.toDomain()
    override suspend fun getCachedParsed(songId: String): ParsedSongDto? = songDao.getSongById(songId)?.toParsedDto()

    override suspend fun upsertStub(sourceUrl: String, title: String, artist: String): Song {
        songDao.getBySourceUrl(sourceUrl)?.let { return it.toDomain() }
        val saved = api.post<StubSongRequest, SongDto>("songs/stubs", StubSongRequest(sourceUrl, title, artist))
        val entity = saved.toEntity()
        songDao.upsert(entity)
        return entity.toDomain()
    }

    override suspend fun hydrateFromUg(sourceUrl: String) {
        persist(fetchAndIngest(sourceUrl, votes = 0), sourceUrl)
    }

    override suspend fun getTabSong(tabUrl: String, votes: Int): ParsedSongDto {
        val song = fetchAndIngest(tabUrl, votes)
        runCatching { persist(song, tabUrl) }
            .onFailure { Log.w(TAG, "Could not cache ingested song: ${it.message}") }
        return song
    }

    private suspend fun fetchAndIngest(sourceUrl: String, votes: Int): ParsedSongDto {
        return ingestor.ingest(sourceUrl, votes)
    }

    private suspend fun persist(parsed: ParsedSongDto, sourceUrl: String) {
        val id = parsed.id ?: songDao.getBySourceUrl(sourceUrl)?.id ?: sourceUrl
        songDao.upsert(parsed.toSongEntity(sourceUrl, id))
    }

    override suspend fun getCatalogChordShapes(chordName: String, tuning: String?, sourceUrl: String): List<ChordShapeDto> {
        if (chordName.isBlank()) return emptyList()
        val query = listOf("chord_name" to chordName, "tuning" to tuning.orEmpty(), "source_url" to sourceUrl)
            .joinToString("&") { (key, value) -> "$key=${URLEncoder.encode(value, "UTF-8")}" }
        return runCatching { api.get<ChordShapeSearchResponse>("chord-shapes?$query").shapes }
            .getOrElse { Log.w(TAG, "Chord-shape lookup failed: ${it.message}"); emptyList() }
    }

    override fun searchSongs(query: String, page: Int): Flow<SearchPage> =
        if (page > 1) nextPageFlow(query, page) else firstPageFlow(query)

    private fun firstPageFlow(query: String): Flow<SearchPage> = flow {
        coroutineScope {
            val ug = async { runCatching { fetchUgPageSkippingEmpty(query, 1) } }
            val saved = dedup(api.post<SearchSongsRequest, SearchResponse>("songs/search", SearchSongsRequest(query, 1)).results.map { it.toDomain() })
            emit(SearchPage(saved, hasMore = false, pagesConsumed = 0))
            ug.await().onSuccess { emit(merge(saved, it)) }
                .onFailure { Log.w(TAG, "UG search failed: ${it.message}") }
        }
    }

    private fun nextPageFlow(query: String, page: Int): Flow<SearchPage> = flow {
        emit(fetchUgPageSkippingEmpty(query, page))
    }

    private suspend fun fetchUgPageSkippingEmpty(query: String, start: Int, maxExtraPages: Int = 2): SearchPage {
        var page = start
        var last = SearchPage(emptyList(), false)
        while (page <= start + maxExtraPages) {
            last = fetchSingleUgPage(query, page)
            val consumed = page - start + 1
            if (last.results.isNotEmpty() || !last.hasMore) return last.copy(pagesConsumed = consumed)
            page++
        }
        return last.copy(pagesConsumed = maxExtraPages + 1)
    }

    private suspend fun fetchSingleUgPage(query: String, page: Int): SearchPage {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val url = "https://www.ultimate-guitar.com/search.php?page=$page&value=$encoded&search_type=title"
        val result = ugSource.fetchSearchResults(url) ?: return SearchPage(emptyList(), false)
        val rows = result.results.filter(::keepable).map { it.toSearchResult() }
            .groupBy { it.dedupKey() }.values.map { it.maxBy { row -> row.votes } }
        return SearchPage(rows, result.hasMore, pagesConsumed = 1)
    }

    private fun merge(saved: List<SearchResult>, ug: SearchPage): SearchPage {
        val byKey = ug.results.associateBy { it.dedupKey() }
        val enriched = saved.map { local -> byKey[local.dedupKey()]?.let { remote ->
            local.copy(
                rating = if (local.rating == 0f) remote.rating else local.rating,
                votes = maxOf(local.votes, remote.votes),
                albumCoverUrl = local.albumCoverUrl ?: remote.albumCoverUrl,
                artistCoverUrl = local.artistCoverUrl ?: remote.artistCoverUrl,
            )
        } ?: local }
        val savedKeys = saved.map { it.dedupKey() }.toSet()
        return SearchPage(enriched + ug.results.filterNot { it.dedupKey() in savedKeys }, ug.hasMore, ug.pagesConsumed)
    }

    private fun dedup(rows: List<SearchResult>): List<SearchResult> = rows.groupBy { it.dedupKey() }.values.map { it.maxBy { row -> row.votes } }
    private fun keepable(row: UgScrapedResult): Boolean =
        isAllowedSearchType(row.type) &&
            !row.tabUrl.startsWith("https://www.ultimate-guitar.com/pro")
    private fun UgScrapedResult.toSearchResult() = SearchResult(songId.toString(), songName, artistName, type, rating.toFloat(), votes, tabUrl, null, coverUrl)
    private companion object {
        const val TAG = "DynamoSongRepository"
    }
}

private val ALLOWED_SEARCH_TYPES = setOf("Chords", "Tab", "Bass", "Ukulele")

private val TYPE_ALIASES = mapOf(
    "Tabs" to "Tab",
    "Bass Tab" to "Bass",
    "Bass Tabs" to "Bass",
    "Ukulele Chords" to "Ukulele",
)

internal fun isAllowedSearchType(type: String): Boolean = canonicalSearchType(type) != null

internal fun canonicalSearchType(type: String): String? {
    ALLOWED_SEARCH_TYPES.firstOrNull { it.equals(type, ignoreCase = true) }?.let { return it }
    return TYPE_ALIASES.entries.firstOrNull { it.key.equals(type, ignoreCase = true) }?.value
}

@Serializable data class SearchSongsRequest(val query: String, val page: Int)
@Serializable data class StubSongRequest(@SerialName("source_url") val sourceUrl: String, val title: String, val artist: String)
@Serializable data class ChordShapeSearchResponse(val shapes: List<ChordShapeDto> = emptyList())
