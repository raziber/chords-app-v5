package com.raziber.chordsapp.ui.screen.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.repository.SongRepository
import com.raziber.chordsapp.domain.usecase.ObserveSongsUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class HomeUiState(
    val query: String = "",
    val songs: List<Song> = emptyList()
)

@HiltViewModel
class HomeViewModel @Inject constructor(
    observeSongsUseCase: ObserveSongsUseCase,
    private val songRepository: SongRepository
) : ViewModel() {

    private val query = MutableStateFlow("")

    val uiState: StateFlow<HomeUiState> = combine(query, observeSongsUseCase()) { searchQuery, songs ->
        HomeUiState(
            query = searchQuery,
            songs = songs.filter {
                it.title.contains(searchQuery, ignoreCase = true) ||
                    it.artist.contains(searchQuery, ignoreCase = true)
            }
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = HomeUiState()
    )

    init {
        viewModelScope.launch {
            songRepository.seedSongsIfEmpty()
        }
    }

    fun onSearchChanged(value: String) {
        query.update { value }
    }
}
