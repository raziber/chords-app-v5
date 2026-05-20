package com.raziber.chordsapp.ui.screen.playlist

import android.util.Log
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.domain.model.Playlist
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.repository.PlaylistRepository
import com.raziber.chordsapp.ui.navigation.Routes
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject


data class PlaylistDetailUiState(
    val playlist: Playlist? = null,
    val items: List<Song> = emptyList(),
    val isLoading: Boolean = true,
)

@HiltViewModel
class PlaylistDetailViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val playlistRepository: PlaylistRepository,
) : ViewModel() {

    private val playlistId: String =
        savedStateHandle.get<String>(Routes.PLAYLIST_ID_ARG).orEmpty()

    val uiState: StateFlow<PlaylistDetailUiState> = combine(
        playlistRepository.observePlaylist(playlistId),
        playlistRepository.observePlaylistItems(playlistId),
    ) { playlist, items ->
        PlaylistDetailUiState(playlist = playlist, items = items, isLoading = false)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), PlaylistDetailUiState())

    val likedSourceUrls: StateFlow<Set<String>> = playlistRepository.observeLikedSourceUrls()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())

    fun toggleLike(sourceUrl: String, title: String, artist: String) {
        if (sourceUrl.isBlank()) return
        viewModelScope.launch {
            runCatching { playlistRepository.toggleLike(sourceUrl, title, artist) }
                .onFailure { Log.w(TAG, "toggleLike failed: ${it.message}") }
        }
    }

    fun renamePlaylist(name: String) {
        viewModelScope.launch {
            runCatching { playlistRepository.renamePlaylist(playlistId, name) }
                .onFailure { Log.w(TAG, "renamePlaylist failed: ${it.message}") }
        }
    }

    fun deletePlaylist() {
        viewModelScope.launch {
            runCatching { playlistRepository.deletePlaylist(playlistId) }
                .onFailure { Log.w(TAG, "deletePlaylist failed: ${it.message}") }
        }
    }

    suspend fun confirmRemove(song: Song) {
        runCatching { playlistRepository.removeSongFromPlaylist(playlistId, song.id) }
            .onFailure { Log.w(TAG, "removeSongFromPlaylist failed: ${it.message}") }
    }

    suspend fun undoRemove(song: Song) {
        runCatching {
            playlistRepository.addSongToPlaylist(
                playlistId,
                song.sourceUrl,
                song.title,
                song.artist,
            )
        }.onFailure { Log.w(TAG, "undoRemove failed: ${it.message}") }
    }

    private companion object { const val TAG = "PlaylistDetailVM" }
}
