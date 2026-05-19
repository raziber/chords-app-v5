package com.raziber.chordsapp.ui.screen.song

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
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
import com.raziber.chordsapp.domain.model.typeFromTabUrl

@Composable
fun SongScreen(
    songId: String,
    state: SongUiState,
    onLoadSong: (String) -> Unit,
    optionsOverride: List<SongTypeOption>? = null,
    onVariantClick: (SongTypeOption, List<SongTypeOption>) -> Unit = { _, _ -> },
) {
    LaunchedEffect(songId) { onLoadSong(songId) }

    when {
        state.isLoading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        state.error != null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(state.error, color = MaterialTheme.colorScheme.error)
        }
        state.parsedSong != null -> ParsedSongContent(state.parsedSong, optionsOverride, onVariantClick)
        state.song != null -> Column(
            Modifier.fillMaxSize().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                state.song.title,
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Text(
                state.song.artist,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                state.song.rawContent.orEmpty(),
                fontFamily = FontFamily.Monospace,
                color = MaterialTheme.colorScheme.onSurface
            )
        }
        else -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(
                "Song not found",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun ParsedSongContent(
    song: ParsedSongDto,
    optionsOverride: List<SongTypeOption>?,
    onVariantClick: (SongTypeOption, List<SongTypeOption>) -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(0.dp)
    ) {
        item { SongHeader(song, optionsOverride, onVariantClick) }

        song.sections.forEach { section ->
            item { SectionLabel(section.name) }
            items(section.lines) { line -> SongLineItem(line) }
            item { Spacer(Modifier.height(12.dp)) }
        }

        item { Spacer(Modifier.height(32.dp)) }
    }
}

@Composable
private fun SongHeader(
    song: ParsedSongDto,
    optionsOverride: List<SongTypeOption>?,
    onVariantClick: (SongTypeOption, List<SongTypeOption>) -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 20.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Text(
                song.title,
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Text(
                song.artist,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            val metaChips = buildList {
                song.tonality?.takeIf { it.isNotBlank() }?.let { add("Key  $it") }
                song.capo?.takeIf { it > 0 }?.let { add("Capo $it") }
                song.tuning?.takeIf { it.isNotBlank() }?.let { add(it) }
                song.difficulty?.takeIf { it.isNotBlank() }
                    ?.let { add(it.replaceFirstChar { c -> c.uppercase() }) }
                if (song.votes > 0) add("${song.votes} ♥")
            }
            // Prefer the explicit options passed through the nav graph (richer
            // and survives switches between non-chords variants) over deriving
            // from this page's `versions` (which only lists same-instrument
            // alternates on non-chords pages).
            val typeOptions = optionsOverride
                ?: remember(song.versions) { groupTypesFromTabVersions(song.versions) }
            val currentType = remember(song.sourceUrl) { typeFromTabUrl(song.sourceUrl) }
            val showSwitcher = typeOptions.size > 1
            if (showSwitcher || metaChips.isNotEmpty()) {
                Spacer(Modifier.height(8.dp))
                HeaderChipsRow(
                    metaChips = metaChips,
                    typeOptions = if (showSwitcher) typeOptions else emptyList(),
                    currentType = currentType,
                    onVariantClick = onVariantClick,
                )
            }
        }
    }
    Spacer(Modifier.height(16.dp))
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HeaderChipsRow(
    metaChips: List<String>,
    typeOptions: List<SongTypeOption>,
    currentType: String?,
    onVariantClick: (SongTypeOption, List<SongTypeOption>) -> Unit,
) {
    FlowRow(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (typeOptions.isNotEmpty()) {
            VersionSwitcherChip(
                options = typeOptions,
                currentType = currentType,
                onVariantClick = onVariantClick,
            )
        }
        metaChips.forEach { MetaChip(it) }
    }
}

@Composable
private fun MetaChip(label: String) {
    Surface(
        shape = CircleShape,
        color = MaterialTheme.colorScheme.primaryContainer,
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onPrimaryContainer,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
        )
    }
}

@Composable
private fun VersionSwitcherChip(
    options: List<SongTypeOption>,
    currentType: String?,
    onVariantClick: (SongTypeOption, List<SongTypeOption>) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    // Fall back to the highest-voted option's label if we couldn't derive the
    // current type from the URL — better than showing nothing.
    val triggerLabel = currentType ?: options.first().type
    Box {
        Surface(
            shape = CircleShape,
            color = MaterialTheme.colorScheme.secondaryContainer,
            modifier = Modifier.clickable { expanded = true },
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
            ) {
                Text(
                    triggerLabel,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                )
                Icon(
                    Icons.Default.ArrowDropDown,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSecondaryContainer,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
        ) {
            options.forEach { opt ->
                val isCurrent = opt.type == currentType
                DropdownMenuItem(
                    text = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                opt.type,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = if (isCurrent) FontWeight.SemiBold else FontWeight.Normal,
                                modifier = Modifier.weight(1f),
                            )
                            if (opt.votes > 0) {
                                Text(
                                    text = opt.votes.toString(),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(horizontal = 12.dp),
                                )
                            }
                            if (isCurrent) {
                                Icon(
                                    Icons.Default.Check,
                                    contentDescription = "Current version",
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(18.dp),
                                )
                            } else {
                                Spacer(Modifier.size(18.dp))
                            }
                        }
                    },
                    onClick = {
                        expanded = false
                        if (!isCurrent) onVariantClick(opt, options)
                    },
                )
            }
        }
    }
}

@Composable
private fun SectionLabel(name: String) {
    Spacer(Modifier.height(24.dp))
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            modifier = Modifier
                .width(4.dp)
                .height(26.dp)
                .background(
                    color = MaterialTheme.colorScheme.primary,
                    shape = RoundedCornerShape(2.dp)
                )
        )
        Spacer(Modifier.width(12.dp))
        Text(
            text = name,
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
    Spacer(Modifier.height(12.dp))
}

@Composable
private fun SongLineItem(line: SongLineDto) {
    when (line) {
        is ChordLineDto -> Text(
            text = buildChordString(line),
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.SemiBold,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.primary
        )
        is LyricsLineDto -> Text(
            text = line.text,
            fontFamily = FontFamily.Monospace,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface
        )
        is TabBlockDto -> Column {
            line.lines.forEach { tabLine ->
                Text(
                    text = tabLine,
                    fontFamily = FontFamily.Monospace,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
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
