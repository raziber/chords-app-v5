package com.raziber.chordsapp.ui.screen.addtoplaylist

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.domain.model.PlaylistRow
import com.raziber.chordsapp.domain.repository.PlaylistRepository
import com.raziber.chordsapp.domain.repository.SongRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

data class AddToPlaylistUiState(
    val rows: List<PlaylistRow> = emptyList(),
    val membership: Set<String> = emptySet(),
    val isLoading: Boolean = true,
)

@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class AddToPlaylistViewModel @Inject constructor(
    private val playlistRepository: PlaylistRepository,
    private val songRepository: SongRepository,
) : ViewModel() {

    private val sourceUrl = MutableStateFlow<String?>(null)
    private val title = MutableStateFlow("")
    private val artist = MutableStateFlow("")

    val uiState: StateFlow<AddToPlaylistUiState> = sourceUrl
        .filterNotNull()
        .flatMapLatest { url ->
            combine(
                playlistRepository.observeLibraryRows(),
                playlistRepository.observeSongPlaylistMembership(url),
            ) { rows, membership ->
                AddToPlaylistUiState(rows = rows, membership = membership, isLoading = false)
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), AddToPlaylistUiState())

    fun bind(sourceUrl: String, title: String, artist: String) {
        this.sourceUrl.value = sourceUrl
        this.title.value = title
        this.artist.value = artist
    }

    fun toggle(playlistId: String, currentlyIn: Boolean) {
        val url = sourceUrl.value ?: return
        viewModelScope.launch {
            runCatching {
                if (currentlyIn) {
                    val songId = songRepository.getSongBySourceUrl(url)?.id
                    if (songId != null) {
                        playlistRepository.removeSongFromPlaylist(playlistId, songId)
                    }
                } else {
                    playlistRepository.addSongToPlaylist(playlistId, url, title.value, artist.value)
                }
            }.onFailure { Log.w(TAG, "toggle failed for $playlistId: ${it.message}") }
        }
    }

    fun createPlaylistAndAdd(name: String) {
        val url = sourceUrl.value ?: return
        viewModelScope.launch {
            runCatching {
                val created = playlistRepository.createPlaylist(name)
                playlistRepository.addSongToPlaylist(created.id, url, title.value, artist.value)
            }.onFailure { Log.w(TAG, "createPlaylistAndAdd failed: ${it.message}") }
        }
    }

    private companion object { const val TAG = "AddToPlaylistVM" }
}
