package com.raziber.chordsapp.data.repository

import android.util.Log
import com.raziber.chordsapp.data.auth.SupabaseClientProvider
import com.raziber.chordsapp.data.local.SongDao
import com.raziber.chordsapp.data.local.toDomain
import com.raziber.chordsapp.data.remote.ChordShapeDto
import com.raziber.chordsapp.data.remote.ChordShapeCatalogDto
import com.raziber.chordsapp.data.remote.GetSongResponse
import com.raziber.chordsapp.data.remote.ParsedSongDto
import com.raziber.chordsapp.data.remote.SearchResponse
import com.raziber.chordsapp.data.remote.SongDto
import com.raziber.chordsapp.data.remote.SongUpsertDto
import com.raziber.chordsapp.data.remote.UgScrapedResult
import com.raziber.chordsapp.data.remote.UgSearchPage
import com.raziber.chordsapp.data.remote.UgWebViewFetcher
import com.raziber.chordsapp.data.remote.inferChordCatalogInstrument
import com.raziber.chordsapp.data.remote.normalizeChordCatalogKey
import com.raziber.chordsapp.data.remote.normalizeChordCatalogName
import com.raziber.chordsapp.data.remote.normalizeChordCatalogTuningName
import com.raziber.chordsapp.data.remote.toDomain
import com.raziber.chordsapp.data.remote.toChordShapeDto
import com.raziber.chordsapp.data.remote.toChordShapeCatalogRows
import com.raziber.chordsapp.data.remote.toEntity
import com.raziber.chordsapp.data.remote.toParsedDto
import com.raziber.chordsapp.data.remote.toSongEntity
import com.raziber.chordsapp.data.remote.toUpsertDto
import com.raziber.chordsapp.domain.model.SearchPage
import com.raziber.chordsapp.domain.model.SearchResult
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.model.dedupKey
import com.raziber.chordsapp.domain.repository.SongRepository
import io.github.jan.supabase.functions.functions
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

    override suspend fun getSongBySourceUrl(sourceUrl: String): Song? =
        songDao.getBySourceUrl(sourceUrl)?.toDomain()

    override suspend fun getCachedParsed(songId: String): ParsedSongDto? {
        val parsed = songDao.getSongById(songId)?.toParsedDto()
        if (parsed != null) syncChordShapeCatalog(parsed)
        return parsed
    }

    override suspend fun upsertStub(sourceUrl: String, title: String, artist: String): Song {
        songDao.getBySourceUrl(sourceUrl)?.let { return it.toDomain() }

        val stub = SongUpsertDto(
            title = title,
            artist = artist,
            sourceUrl = sourceUrl,
        )
        val saved = client.from("songs")
            .upsert(stub, onConflict = "source_url") { select() }
            .decodeSingle<SongDto>()
        val entity = saved.toEntity()
        songDao.upsert(entity)
        return entity.toDomain()
    }

    override suspend fun hydrateFromUg(sourceUrl: String) {
        val parsed = fetchHydrated(sourceUrl, votes = 0)
        persistHydrated(sourceUrl, parsed)
    }

    override suspend fun getTabSong(tabUrl: String, votes: Int): ParsedSongDto {
        val parsed = fetchHydrated(tabUrl, votes)
        runCatching { persistHydrated(tabUrl, parsed) }
            .onFailure { Log.w("SongRepository", "persistHydrated failed for $tabUrl: ${it.message}") }
        return parsed
    }

    private suspend fun fetchHydrated(sourceUrl: String, votes: Int): ParsedSongDto {
        // UG dropped its data-content= JSON blob; the parser now consumes
        // window.UGAPP.store.page.data, which is only populated inside a WebView.
        val pageData = ugWebViewFetcher.fetchTabPageData(sourceUrl)
        if (pageData == null) {
            Log.w("SongRepository", "fetchTabPageData returned null for $sourceUrl")
        }
        val response = client.functions.invoke(
            function = "get-song",
            body = buildJsonObject {
                put("tab_url", sourceUrl)
                put("votes", votes)
                if (pageData != null) put("page_data", pageData)
            }
        )
        return json.decodeFromString<GetSongResponse>(response.bodyAsText()).song
    }

    private suspend fun persistHydrated(sourceUrl: String, parsed: ParsedSongDto) {
        val existingId = songDao.getBySourceUrl(sourceUrl)?.id
        // The id passed here is only used to build the entity that holds the
        // jsonb-encoded payload; it gets discarded on upsert (toUpsertDto omits id)
        // and the real id comes back in the response.
        val entity = parsed.toSongEntity(sourceUrl = sourceUrl, id = existingId.orEmpty())
        val saved = client.from("songs")
            .upsert(entity.toUpsertDto(), onConflict = "source_url") { select() }
            .decodeSingle<SongDto>()
        songDao.upsert(saved.toEntity().copy(createdAt = entity.createdAt))
    }

    private suspend fun syncChordShapeCatalog(parsed: ParsedSongDto, fallbackSourceUrl: String? = null) {
        val rows = parsed.toChordShapeCatalogRows(fallbackSourceUrl)
        if (rows.isEmpty()) return
        runCatching {
            client.from("chord_shape_catalog").upsert(
                rows,
                onConflict = "normalized_chord_name,instrument,tuning_key,shape_key",
                ignoreDuplicates = true,
            )
        }.onFailure {
            Log.w("SongRepository", "syncChordShapeCatalog failed: ${it.message}")
        }
    }

    override suspend fun getCatalogChordShapes(
        chordName: String,
        tuning: String?,
        sourceUrl: String,
    ): List<ChordShapeDto> {
        val normalizedChordName = normalizeChordCatalogName(chordName)
        if (normalizedChordName.isBlank()) return emptyList()
        val tuningKey = normalizeChordCatalogKey(normalizeChordCatalogTuningName(tuning))
        val instrument = inferChordCatalogInstrument(sourceUrl)

        return runCatching {
            client.from("chord_shape_catalog")
                .select {
                    filter {
                        eq("normalized_chord_name", normalizedChordName)
                        eq("instrument", instrument)
                        eq("tuning_key", tuningKey)
                    }
                }
                .decodeList<ChordShapeCatalogDto>()
                .sortedWith(
                    compareByDescending<ChordShapeCatalogDto> { it.seenCount }
                        .thenBy { it.chordName }
                        .thenBy { it.shapeKey }
                )
                .distinctBy { it.shapeKey }
                .map { it.toChordShapeDto() }
        }.getOrElse {
            Log.w("SongRepository", "getCatalogChordShapes failed: ${it.message}")
            emptyList()
        }
    }

    override fun searchSongs(query: String, page: Int): Flow<SearchPage> =
        if (page > 1) nextPageFlow(query, page) else firstPageFlow(query)

    // First page: DB rows are emitted immediately, then a second emission with DB+UG merged.
    private fun firstPageFlow(query: String): Flow<SearchPage> = flow {
        coroutineScope {
            val ugDeferred = async { runCatching { invokeUgSearchSkippingEmpty(query, startPage = 1) } }
            val dbResults = dedupByKey(invokeDbSearch(query).results, label = "db[$query]")
            emit(SearchPage(results = dbResults, hasMore = false, pagesConsumed = 0))

            val ugPage = ugDeferred.await().getOrElse {
                Log.w(DEDUP_TAG, "UG search failed: ${it.message}")
                return@coroutineScope
            }
            Log.d(DEDUP_TAG, "UG page[$query]: ${ugPage.results.size} results, hasMore=${ugPage.hasMore}, consumed=${ugPage.pagesConsumed}")
            emit(mergeDbAndUg(dbResults, ugPage))
        }
    }

    // Pages 2+: UG-only, single emission. DB is fully loaded on the first emission.
    private fun nextPageFlow(query: String, page: Int): Flow<SearchPage> = flow {
        emit(invokeUgSearchSkippingEmpty(query, page))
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

    /**
     * Fetch UG starting at [startPage]. If a page is empty after Pro/Official filtering but UG
     * still claims more pages exist, skip forward up to [maxExtraPages] times instead of handing
     * the caller an empty page that they'd have to manually paginate past. Returns the first
     * non-empty page found (or the last page tried if all were empty), with `pagesConsumed`
     * reflecting how far the cursor moved so the caller can advance correctly.
     */
    private suspend fun invokeUgSearchSkippingEmpty(
        query: String,
        startPage: Int,
        maxExtraPages: Int = 2
    ): SearchPage {
        var page = startPage
        val lastPage = startPage + maxExtraPages
        var last: SearchPage = SearchPage(emptyList(), hasMore = false, pagesConsumed = 0)
        while (page <= lastPage) {
            last = fetchSingleUgPage(query, page)
            val consumed = page - startPage + 1
            if (last.results.isNotEmpty() || !last.hasMore) {
                return last.copy(pagesConsumed = consumed)
            }
            Log.d(DEDUP_TAG, "ug page $page empty after filter, skipping forward (hasMore=true)")
            page++
        }
        return last.copy(pagesConsumed = lastPage - startPage + 1)
    }

    private suspend fun fetchSingleUgPage(query: String, page: Int): SearchPage {
        // UG search is fully client-side now: WebView loads the page (passing CF), JS
        // extractor reads the rendered DOM. Bypasses the edge function entirely for UG.
        val encodedQuery = java.net.URLEncoder.encode(query, "UTF-8")
        val url = "https://www.ultimate-guitar.com/search.php?page=$page&value=$encodedQuery&search_type=title"
        val ugPage = ugWebViewFetcher.fetchSearchResults(url) ?: return SearchPage(emptyList(), false)
        return toSearchPage(ugPage)
    }

    private fun toSearchPage(ug: UgSearchPage): SearchPage {
        // UG's data-tab-id is per-transcription, not per-song. Map to SearchResult
        // first, then collapse by dedupKey() (song-level URL slug) keeping top-voted.
        val mapped = ug.results
            .filter { keepableUgResult(it) }
            .map { it.toSearchResult() }
        logRows("ug raw rows", mapped)
        val results = mapped
            .groupBy { it.dedupKey() }
            .values
            .map { group -> group.maxByOrNull { it.votes } ?: group.first() }
        Log.d(DEDUP_TAG, "ug after collapse: ${results.size} results")
        return SearchPage(results = results, hasMore = ug.hasMore, pagesConsumed = 1)
    }

    private fun UgScrapedResult.toSearchResult() = SearchResult(
        id = songId.toString(),
        title = songName,
        artist = artistName,
        type = type,
        rating = rating.toFloat(),
        votes = votes,
        tabUrl = tabUrl,
        contentVersion = null,
        albumCoverUrl = coverUrl,
    )

    private fun keepableUgResult(r: UgScrapedResult): Boolean =
        isAllowedSearchType(r.type) &&
            !r.tabUrl.startsWith("https://www.ultimate-guitar.com/pro")

    private fun mergeDbAndUg(dbResults: List<SearchResult>, ugPage: SearchPage): SearchPage {
        // Dedup by song-level URL slug, not exact tab_url: a saved DB row is usually a
        // different transcription of the same song than what UG returns today, but the
        // user expects to see one row per song.
        val ugByKey = ugPage.results.associateBy { it.dedupKey() }
        val enrichedDb = dbResults.map { db ->
            ugByKey[db.dedupKey()]?.let { ug ->
                db.copy(
                    rating = if (db.rating == 0f) ug.rating else db.rating,
                    // Always show the higher vote count — UG is the live source of truth.
                    votes = maxOf(db.votes, ug.votes),
                    // DB-side cover (from songs.album_cover_url) is authoritative when present;
                    // fall back to UG's so first-search rows aren't coverless.
                    albumCoverUrl = db.albumCoverUrl ?: ug.albumCoverUrl,
                )
            } ?: db
        }
        val savedKeys = dbResults.map { it.dedupKey() }.toSet()
        val newUg = ugPage.results.filterNot { it.dedupKey() in savedKeys }
        Log.d(DEDUP_TAG, "merge db=${dbResults.size} ug=${ugPage.results.size} -> kept db=${enrichedDb.size} new ug=${newUg.size}")
        logRows("out db", enrichedDb)
        logRows("out ug", newUg)
        return SearchPage(
            results = enrichedDb + newUg,
            hasMore = ugPage.hasMore,
            pagesConsumed = ugPage.pagesConsumed
        )
    }

    /**
     * Drops same-`dedupKey()` duplicates from a flat list, keeping the highest-voted
     * entry for each key. Preserves first-seen position. Used on the DB-only emission
     * (the same song could be saved as multiple Supabase rows by an older client).
     */
    private fun dedupByKey(rows: List<SearchResult>, label: String): List<SearchResult> {
        if (rows.size < 2) return rows
        val byKey = LinkedHashMap<String, SearchResult>(rows.size)
        for (r in rows) {
            val prev = byKey[r.dedupKey()]
            if (prev == null || r.votes > prev.votes) byKey[r.dedupKey()] = r
        }
        if (byKey.size != rows.size) {
            Log.d(DEDUP_TAG, "dedup $label: ${rows.size} -> ${byKey.size}")
            logRows("in  $label", rows)
            logRows("out $label", byKey.values.toList())
        }
        return byKey.values.toList()
    }

    private fun logRows(label: String, rows: List<SearchResult>) {
        if (rows.isEmpty()) return
        Log.d(DEDUP_TAG, "$label: ${rows.size}")
        rows.forEach { r ->
            Log.d(DEDUP_TAG, "  $label title='${r.title}' type='${r.type}' votes=${r.votes} url=${r.tabUrl} key=${r.dedupKey()}")
        }
    }

    companion object {
        private const val DEDUP_TAG = "SearchDedup"
        private val json = Json { ignoreUnknownKeys = true }
    }
}

/**
 * Search shows only these UG transcription types. Everything else (Video, Drums,
 * Guitar Pro, Power, Pro, Official, ...) is hidden — user only wants to play
 * along on guitar, ukulele, or bass.
 *
 * Match is case-insensitive; UG normalizes to these casings but defensive in case
 * the scraper falls through to a raw label.
 */
private val ALLOWED_SEARCH_TYPES = setOf("Chords", "Tab", "Bass", "Ukulele")

// UG emits different type strings depending on the surface: search rows use
// "Tab"/"Ukulele" (singular, scraped from URL slugs) while `tab_view.versions`
// uses "Tabs"/"Ukulele Chords"/"Bass Tabs" (compound, scraped from UG's own
// versions sidebar). Both refer to the same instrument variant, so we collapse
// them onto a single canonical label.
private val TYPE_ALIASES = mapOf(
    "Tabs" to "Tab",
    "Bass Tab" to "Bass",
    "Bass Tabs" to "Bass",
    "Ukulele Chords" to "Ukulele",
)

internal fun isAllowedSearchType(type: String): Boolean =
    canonicalSearchType(type) != null

/**
 * Returns the canonical capitalization of an allowed search type ("Chords"/"Tab"/
 * "Bass"/"Ukulele"), or null when the input is not in the allowlist. Use this
 * when displaying or grouping by type so casing stays consistent regardless of
 * what the scraper emitted.
 */
internal fun canonicalSearchType(type: String): String? {
    ALLOWED_SEARCH_TYPES.firstOrNull { it.equals(type, ignoreCase = true) }?.let { return it }
    return TYPE_ALIASES.entries.firstOrNull { it.key.equals(type, ignoreCase = true) }?.value
}
