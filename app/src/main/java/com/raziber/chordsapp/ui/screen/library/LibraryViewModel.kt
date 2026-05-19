package com.raziber.chordsapp.ui.screen.library

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.domain.model.PlaylistRow
import com.raziber.chordsapp.domain.repository.PlaylistRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

data class LibraryUiState(
    val rows: List<PlaylistRow> = emptyList(),
    val isLoading: Boolean = true,
)

@HiltViewModel
class LibraryViewModel @Inject constructor(
    private val playlistRepository: PlaylistRepository,
) : ViewModel() {

    private val loadingFlag = MutableStateFlow(true)

    val uiState: StateFlow<LibraryUiState> = combine(
        playlistRepository.observeLibraryRows(),
        loadingFlag,
    ) { rows, loading ->
        LibraryUiState(rows = rows, isLoading = loading && rows.isEmpty())
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = LibraryUiState(),
    )

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            runCatching { playlistRepository.syncFromRemote() }
                .onFailure { Log.w(TAG, "syncFromRemote failed: ${it.message}") }
            loadingFlag.value = false
        }
    }

    fun createPlaylist(name: String) {
        viewModelScope.launch {
            runCatching { playlistRepository.createPlaylist(name) }
                .onFailure { Log.w(TAG, "createPlaylist failed: ${it.message}") }
        }
    }

    fun renamePlaylist(id: String, name: String) {
        viewModelScope.launch {
            runCatching { playlistRepository.renamePlaylist(id, name) }
                .onFailure { Log.w(TAG, "renamePlaylist failed: ${it.message}") }
        }
    }

    fun deletePlaylist(id: String) {
        viewModelScope.launch {
            runCatching { playlistRepository.deletePlaylist(id) }
                .onFailure { Log.w(TAG, "deletePlaylist failed: ${it.message}") }
        }
    }

    private companion object { const val TAG = "LibraryViewModel" }
}
