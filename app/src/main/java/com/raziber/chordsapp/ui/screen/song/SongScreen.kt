package com.raziber.chordsapp.ui.screen.song

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
fun SongScreen(
    songId: String,
    state: SongUiState,
    onLoadSong: (String) -> Unit
) {
    LaunchedEffect(songId) {
        onLoadSong(songId)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        Text(text = state.song?.title ?: "Song")
        Text(text = state.song?.rawContent ?: "Song content placeholder")
    }
}
