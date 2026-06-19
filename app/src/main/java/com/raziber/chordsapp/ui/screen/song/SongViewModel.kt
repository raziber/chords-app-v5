package com.raziber.chordsapp.ui.screen.song

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.data.remote.ChordShapeDto
import com.raziber.chordsapp.data.remote.ParsedSongDto
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.repository.PlaylistRepository
import com.raziber.chordsapp.domain.repository.SongRepository
import com.raziber.chordsapp.domain.usecase.GetSongUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class SongUiState(
    val isLoading: Boolean = false,
    val error: String? = null,
    val song: Song? = null,
    val parsedSong: ParsedSongDto? = null,
    val chordShapeSheet: ChordShapeSheetUiState? = null,
)

data class ChordShapeSheetUiState(
    val requestKey: String,
    val chordName: String,
    val shapes: List<ChordShapeDto> = emptyList(),
    val isLoading: Boolean = false,
    val error: String? = null,
)

@HiltViewModel
class SongViewModel @Inject constructor(
    private val getSongUseCase: GetSongUseCase,
    private val songRepository: SongRepository,
    private val playlistRepository: PlaylistRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(SongUiState())
    val uiState: StateFlow<SongUiState> = _uiState.asStateFlow()

    val likedSourceUrls: StateFlow<Set<String>> = playlistRepository.observeLikedSourceUrls()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())

    fun loadSong(arg: String, votes: Int = 0) {
        if (arg.isBlank()) return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            _uiState.update { it.copy(chordShapeSheet = null) }
            try {
                if (arg.startsWith("http")) {
                    val parsed = songRepository.getTabSong(arg, votes)
                    _uiState.update { it.copy(parsedSong = parsed, isLoading = false) }
                } else {
                    // Opened by id (e.g. tapped from a playlist). Prefer the hydrated
                    // jsonb cached in Room so the parsed view shows instantly without
                    // re-fetching UG. Fall back to fetching by source_url if this is
                    // still a stub.
                    val cached = songRepository.getCachedParsed(arg)
                    if (cached != null) {
                        _uiState.update { it.copy(parsedSong = cached, isLoading = false) }
                    } else {
                        val song = getSongUseCase(arg)
                        if (song != null && song.sourceUrl.isNotBlank()) {
                            val parsed = songRepository.getTabSong(song.sourceUrl, votes)
                            _uiState.update { it.copy(parsedSong = parsed, isLoading = false) }
                        } else {
                            _uiState.update { it.copy(song = song, isLoading = false) }
                        }
                    }
                }
            } catch (e: Exception) {
                Log.e("SongViewModel", "loadSong failed: ${e.javaClass.simpleName}: ${e.message}", e)
                _uiState.update { it.copy(isLoading = false, error = "Failed to load song") }
            }
        }
    }

    fun toggleLike(sourceUrl: String, title: String, artist: String) {
        if (sourceUrl.isBlank()) return
        viewModelScope.launch {
            runCatching { playlistRepository.toggleLike(sourceUrl, title, artist) }
                .onFailure { Log.w("SongViewModel", "toggleLike failed: ${it.message}") }
        }
    }

    fun showChordShapes(
        chordName: String,
        tuning: String?,
        sourceUrl: String,
        fallbackShapes: List<ChordShapeDto>,
    ) {
        val cleanedChord = chordName.trim()
        if (cleanedChord.isBlank()) return
        val requestKey = listOf(cleanedChord, tuning.orEmpty(), sourceUrl).joinToString("|")
        val fallback = fallbackShapes.distinctBy { it.shapeIdentity() }
        _uiState.update {
            it.copy(
                chordShapeSheet = ChordShapeSheetUiState(
                    requestKey = requestKey,
                    chordName = cleanedChord,
                    shapes = fallback,
                    isLoading = true,
                )
            )
        }
        viewModelScope.launch {
            val catalogShapes = songRepository.getCatalogChordShapes(
                chordName = cleanedChord,
                tuning = tuning,
                sourceUrl = sourceUrl,
            )
            val shapes = catalogShapes.ifEmpty { fallback }.distinctBy { it.shapeIdentity() }
            _uiState.update { state ->
                val currentSheet = state.chordShapeSheet
                if (currentSheet?.requestKey != requestKey) {
                    state
                } else {
                    state.copy(
                        chordShapeSheet = currentSheet.copy(
                            shapes = shapes,
                            isLoading = false,
                            error = if (shapes.isEmpty()) "No shape data for this chord yet" else null,
                        )
                    )
                }
            }
        }
    }

    fun dismissChordShapes() {
        _uiState.update { it.copy(chordShapeSheet = null) }
    }
}

private fun ChordShapeDto.shapeIdentity(): String =
    listOf(
        frets.joinToString(","),
        fingers.joinToString(","),
        fret.toString(),
        type,
        noteIndex?.toString().orEmpty(),
        notes.joinToString(","),
    ).joinToString("|")
