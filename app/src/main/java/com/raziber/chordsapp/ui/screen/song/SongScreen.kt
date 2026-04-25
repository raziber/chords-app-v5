package com.raziber.chordsapp.ui.screen.song

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.raziber.chordsapp.data.remote.ChordLineDto
import com.raziber.chordsapp.data.remote.EmptyLineDto
import com.raziber.chordsapp.data.remote.LyricsLineDto
import com.raziber.chordsapp.data.remote.ParsedSongDto
import com.raziber.chordsapp.data.remote.SongLineDto
import com.raziber.chordsapp.data.remote.TabBlockDto

@Composable
fun SongScreen(
    songId: String,
    state: SongUiState,
    onLoadSong: (String) -> Unit
) {
    LaunchedEffect(songId) { onLoadSong(songId) }

    when {
        state.isLoading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator()
        }
        state.error != null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(state.error, color = MaterialTheme.colorScheme.error)
        }
        state.parsedSong != null -> ParsedSongContent(state.parsedSong)
        state.song != null -> Column(
            Modifier.fillMaxSize().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(state.song.title, style = MaterialTheme.typography.headlineMedium)
            Text(state.song.artist, style = MaterialTheme.typography.titleMedium)
            Text(state.song.rawContent, fontFamily = FontFamily.Monospace)
        }
        else -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Song not found")
        }
    }
}

@Composable
private fun ParsedSongContent(song: ParsedSongDto) {
    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(0.dp)
    ) {
        item {
            Spacer(Modifier.height(8.dp))
            Text(song.title, style = MaterialTheme.typography.headlineMedium)
            Text(song.artist, style = MaterialTheme.typography.titleMedium)
            val meta = buildList {
                song.tonality?.let { add("Key: $it") }
                song.capo?.takeIf { it > 0 }?.let { add("Capo $it") }
                song.tuning?.let { add("Tuning: $it") }
                song.difficulty?.let { add(it.replaceFirstChar { c -> c.uppercase() }) }
                if (song.votes > 0) add("${song.votes} votes")
            }.joinToString("  ·  ")
            if (meta.isNotBlank()) {
                Text(meta, style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.height(16.dp))
        }

        song.sections.forEach { section ->
            item {
                HorizontalDivider()
                Spacer(Modifier.height(12.dp))
                Text(
                    text = section.name,
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary
                )
                Spacer(Modifier.height(4.dp))
            }
            items(section.lines) { line -> SongLineItem(line) }
            item { Spacer(Modifier.height(8.dp)) }
        }

        item { Spacer(Modifier.height(32.dp)) }
    }
}

@Composable
private fun SongLineItem(line: SongLineDto) {
    when (line) {
        is ChordLineDto -> Text(
            text = buildChordString(line),
            fontFamily = FontFamily.Monospace,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.primary
        )
        is LyricsLineDto -> Text(
            text = line.text,
            fontFamily = FontFamily.Monospace,
            style = MaterialTheme.typography.bodyMedium
        )
        is TabBlockDto -> Column {
            line.lines.forEach { tabLine ->
                Text(
                    text = tabLine,
                    fontFamily = FontFamily.Monospace,
                    style = MaterialTheme.typography.bodySmall
                )
            }
        }
        EmptyLineDto -> Spacer(Modifier.height(6.dp))
    }
}

private fun buildChordString(line: ChordLineDto): String {
    val sb = StringBuilder()
    for (cp in line.chords) {
        while (sb.length < cp.position) sb.append(' ')
        sb.append(cp.chord)
    }
    return sb.toString()
}
