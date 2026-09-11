package com.raziber.chordsapp.ui.screen.home

import android.util.Log
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.domain.model.SearchResult
import com.raziber.chordsapp.domain.repository.PlaylistRepository
import com.raziber.chordsapp.domain.repository.SongRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.Job
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class HomeUiState(
    val query: String = "",
    val results: List<SearchResult> = emptyList(),
    val isLoading: Boolean = false,
    val isLoadingMore: Boolean = false,
    val canLoadMore: Boolean = false,
    val error: String? = null
)

@OptIn(FlowPreview::class)
@HiltViewModel
class HomeViewModel @Inject constructor(
    private val songRepository: SongRepository,
    private val playlistRepository: PlaylistRepository,
    private val savedStateHandle: SavedStateHandle,
) : ViewModel() {

    private val _query = MutableStateFlow(savedStateHandle[SEARCH_QUERY_KEY] ?: "")
    private val _uiState = MutableStateFlow(HomeUiState(query = _query.value))
    val uiState: StateFlow<HomeUiState> = _uiState.asStateFlow()

    val likedSourceUrls: StateFlow<Set<String>> = playlistRepository.observeLikedSourceUrls()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())

    fun toggleLike(sourceUrl: String, title: String, artist: String) {
        if (sourceUrl.isBlank()) return
        viewModelScope.launch {
            runCatching { playlistRepository.toggleLike(sourceUrl, title, artist) }
                .onFailure { Log.w("HomeViewModel", "toggleLike failed: ${it.message}") }
        }
    }

    private var currentPage = 1
    private var paginationJob: Job? = null
    private var activeSearchJob: Job? = null
    private var searchPausedForNavigation = false

    // Retry channel: bypasses `distinctUntilChanged` so the user can re-run
    // the same query after a failure (network flake, server error). Without
    // this, the debounced+deduped query flow swallows resubmissions.
    private val _retryTrigger = MutableSharedFlow<Unit>(extraBufferCapacity = 1)

    init {
        viewModelScope.launch {
            val queryChanges = _query
                .debounce(300)
                .map { it.trim() }
                .distinctUntilChanged()
            val retries = _retryTrigger.map { _query.value.trim() }
            merge(queryChanges, retries)
                .collect { q -> startSearch(q) }
        }
    }

    private fun startSearch(q: String, preserveVisibleResults: Boolean = false) {
        // A new query replaces all UG work for the previous one. In particular, this releases
        // the hidden WebView so a freshly selected song is never stuck behind stale search work.
        activeSearchJob?.cancel()
        paginationJob?.cancel()
        paginationJob = null
        currentPage = 1
        if (q.isBlank()) {
            _uiState.update { it.copy(results = emptyList(), isLoading = false, isLoadingMore = false, error = null, canLoadMore = false) }
            return
        }
        _uiState.update { state ->
            state.copy(
                isLoading = !preserveVisibleResults || state.results.isEmpty(),
                isLoadingMore = preserveVisibleResults && state.results.isNotEmpty(),
                error = null,
                results = if (preserveVisibleResults) state.results else emptyList(),
                canLoadMore = if (preserveVisibleResults) state.canLoadMore else false,
            )
        }
        activeSearchJob = viewModelScope.launch {
            try {
                        // Repo emits up to twice: first the DB-only rows (or empty), then the
                        // merged DB+UG rows. The first emission decides where the spinner sits
                        // (top-level while empty, inline once rows are showing); the second clears
                        // it. If the flow ends after one emission (UG failed), clear it then too.
                        var sawFirstEmission = false
                        songRepository.searchSongs(q, page = 1).collect { page ->
                            // Repo may have skipped past empty-after-filter UG pages; advance our
                            // cursor by what was actually consumed so the next pagination doesn't
                            // re-fetch already-seen pages.
                            if (page.pagesConsumed > 0) currentPage = page.pagesConsumed
                            _uiState.update {
                                val keepExistingOrder = preserveVisibleResults && it.results.isNotEmpty()
                                if (!sawFirstEmission) {
                                    it.copy(
                                        results = if (keepExistingOrder) mergePagedResults(it.results, page.results) else page.results,
                                        isLoading = !keepExistingOrder && page.results.isEmpty(),
                                        isLoadingMore = keepExistingOrder || page.results.isNotEmpty(),
                                        canLoadMore = it.canLoadMore || page.hasMore
                                    )
                                } else {
                                    it.copy(
                                        results = if (keepExistingOrder) mergePagedResults(it.results, page.results) else page.results,
                                        isLoading = false,
                                        isLoadingMore = false,
                                        canLoadMore = page.hasMore
                                    )
                                }
                            }
                            sawFirstEmission = true
                        }
                        _uiState.update { it.copy(isLoading = false, isLoadingMore = false) }
            } catch (_: CancellationException) {
                // Navigation or a newer query stopped this background work deliberately.
            } catch (e: Exception) {
                _uiState.update { it.copy(isLoading = false, isLoadingMore = false, error = "Search failed. Try again.") }
            }
        }
    }

    fun onSearchChanged(value: String) {
        _query.value = value
        _uiState.update { it.copy(query = value) }
        savedStateHandle[SEARCH_QUERY_KEY] = value
    }

    fun onRetry() {
        _retryTrigger.tryEmit(Unit)
    }

    /**
     * Called before navigating to a selected result. Keep the displayed results for Back, but
     * cancel their background UG request so the selected tab owns the one shared WebView.
     */
    fun cancelPendingSearch() {
        searchPausedForNavigation = true
        activeSearchJob?.cancel()
        paginationJob?.cancel()
        paginationJob = null
        _uiState.update { it.copy(isLoading = false, isLoadingMore = false) }
    }

    /** Resume the paused first page when navigating Back without discarding visible results. */
    fun resumeSearchAfterNavigation() {
        if (!searchPausedForNavigation) return
        searchPausedForNavigation = false
        val query = _uiState.value.query.trim()
        if (query.isNotBlank()) startSearch(query, preserveVisibleResults = true)
    }

    fun loadNextPage() {
        val state = _uiState.value
        if (state.isLoadingMore || !state.canLoadMore || state.query.isBlank()) return
        val query = state.query
        paginationJob?.cancel()
        paginationJob = viewModelScope.launch {
            _uiState.update { it.copy(isLoadingMore = true) }
            try {
                // Pagination is a one-shot UG fetch — repo emits exactly once for page>1.
                val nextPage = currentPage + 1
                val result = songRepository.searchSongs(query, page = nextPage).firstOrNull()
                if (result != null && _uiState.value.query == query) {
                    // The repo may have skipped past empty-after-filter pages; advance by
                    // however many UG pages were actually consumed.
                    currentPage = nextPage + (result.pagesConsumed.coerceAtLeast(1) - 1)
                    _uiState.update {
                        it.copy(
                            results = mergePagedResults(it.results, result.results),
                            canLoadMore = result.hasMore,
                            isLoadingMore = false
                        )
                    }
                } else {
                    _uiState.update { it.copy(isLoadingMore = false) }
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(isLoadingMore = false) }
            }
        }
    }

    private companion object { const val SEARCH_QUERY_KEY = "home_search_query" }
}
