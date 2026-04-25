package com.raziber.chordsapp.ui.screen.song

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.data.remote.ParsedSongDto
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.repository.SongRepository
import com.raziber.chordsapp.domain.usecase.GetSongUseCase
import android.util.Log
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class SongUiState(
    val isLoading: Boolean = false,
    val error: String? = null,
    val song: Song? = null,
    val parsedSong: ParsedSongDto? = null
)

@HiltViewModel
class SongViewModel @Inject constructor(
    private val getSongUseCase: GetSongUseCase,
    private val songRepository: SongRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(SongUiState())
    val uiState: StateFlow<SongUiState> = _uiState.asStateFlow()

    fun loadSong(arg: String, votes: Int = 0) {
        if (arg.isBlank()) return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            try {
                if (arg.startsWith("http")) {
                    val parsed = songRepository.getTabSong(arg, votes)
                    _uiState.update { it.copy(parsedSong = parsed, isLoading = false) }
                } else {
                    val song = getSongUseCase(arg)
                    _uiState.update { it.copy(song = song, isLoading = false) }
                }
            } catch (e: Exception) {
                Log.e("SongViewModel", "loadSong failed: ${e.javaClass.simpleName}: ${e.message}", e)
                _uiState.update { it.copy(isLoading = false, error = "Failed to load song") }
            }
        }
    }
}
