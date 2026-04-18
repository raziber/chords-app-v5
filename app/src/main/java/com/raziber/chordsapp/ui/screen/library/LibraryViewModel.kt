package com.raziber.chordsapp.ui.screen.library

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.domain.usecase.ObserveSongsUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import javax.inject.Inject

data class LibraryUiState(
    val hasSongs: Boolean = false
)

@HiltViewModel
class LibraryViewModel @Inject constructor(
    observeSongsUseCase: ObserveSongsUseCase
) : ViewModel() {

    val uiState: StateFlow<LibraryUiState> = observeSongsUseCase()
        .map { songs -> LibraryUiState(hasSongs = songs.isNotEmpty()) }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5_000),
            initialValue = LibraryUiState()
        )
}
