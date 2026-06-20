package com.raziber.chordsapp.ui.screen.song

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.raziber.chordsapp.data.remote.ChordShapeDto
import com.raziber.chordsapp.data.remote.ChordLineDto
import com.raziber.chordsapp.data.remote.EmptyLineDto
import com.raziber.chordsapp.data.remote.LyricsLineDto
import com.raziber.chordsapp.data.remote.ParsedSongDto
import com.raziber.chordsapp.data.remote.SongLineDto
import com.raziber.chordsapp.data.remote.TabBlockDto
import com.raziber.chordsapp.data.remote.normalizeChordCatalogName
import com.raziber.chordsapp.domain.music.ChordTransposer
import com.raziber.chordsapp.domain.music.NoteSpelling
import com.raziber.chordsapp.domain.model.typeFromTabUrl
import com.raziber.chordsapp.ui.screen.addtoplaylist.AddToPlaylistSheet
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull

private const val MIN_TRANSPOSE_SEMITONES = -11
private const val MAX_TRANSPOSE_SEMITONES = 11
private const val DEFAULT_CHORD_SHAPE_FRETS = 5
private const val MAX_AUTO_CHORD_SHAPE_FRETS = 10
private const val DEFAULT_CHORD_STRING_GAP_DP = 28f
private const val DEFAULT_CHORD_FRET_GAP_DP = 36f
private const val DEFAULT_CHORD_TOP_PADDING_DP = 28f
private const val DEFAULT_CHORD_DOT_RADIUS_DP = 8.7f
private const val DEFAULT_CHORD_FRET_STROKE_DP = 1.3f
private const val DEFAULT_CHORD_STRING_STROKE_DP = 1.9f
private const val DEFAULT_CHORD_NUT_STROKE_DP = 5f
private const val DEFAULT_CHORD_FRET_SHADE = 17f
private const val DEFAULT_CHORD_STRING_SHADE = -7f
private val CHORD_LINE_SOLO_HEIGHT = 48.dp
private val CHORD_TEXT_CENTER_Y = 24.dp
private val CHORD_LYRIC_TOP_PADDING = 32.dp
private val CHORD_HITBOX_HORIZONTAL_PADDING = 8.dp
private val CHORD_HITBOX_VERTICAL_PADDING = 8.dp
private val CHORD_HITBOX_MIN_WIDTH = 34.dp
private val CHORD_HITBOX_MIN_HEIGHT = 48.dp
private val CHORD_HITBOX_GAP = 4.dp

@Composable
fun SongScreen(
    songId: String,
    state: SongUiState,
    onLoadSong: (String) -> Unit,
    likedSourceUrls: Set<String>,
    onToggleLike: (sourceUrl: String, title: String, artist: String) -> Unit,
    optionsOverride: List<SongTypeOption>? = null,
    onVariantClick: (SongTypeOption, List<SongTypeOption>) -> Unit = { _, _ -> },
    onShowChordShapes: (
        chordName: String,
        tuning: String?,
        sourceUrl: String,
        fallbackShapes: List<ChordShapeDto>,
    ) -> Unit = { _, _, _, _ -> },
    onDismissChordShapes: () -> Unit = {},
) {
    LaunchedEffect(songId) { onLoadSong(songId) }

    // When the screen was navigated to via an http arg, that arg IS the source url;
    // the ParsedSongDto's own sourceUrl may be blank on older edge-function responses.
    val tabUrlArg = remember(songId) { if (songId.startsWith("http")) songId else null }

    when {
        state.isLoading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        state.error != null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(state.error, color = MaterialTheme.colorScheme.error)
        }
        state.parsedSong != null -> ParsedSongContent(
            song = state.parsedSong,
            fallbackSourceUrl = tabUrlArg,
            optionsOverride = optionsOverride,
            onVariantClick = onVariantClick,
            likedSourceUrls = likedSourceUrls,
            onToggleLike = onToggleLike,
            chordShapeSheet = state.chordShapeSheet,
            onShowChordShapes = onShowChordShapes,
            onDismissChordShapes = onDismissChordShapes,
        )
        state.song != null -> BasicSongContent(
            song = state.song,
            likedSourceUrls = likedSourceUrls,
            onToggleLike = onToggleLike,
        )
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
private fun BasicSongContent(
    song: com.raziber.chordsapp.domain.model.Song,
    likedSourceUrls: Set<String>,
    onToggleLike: (String, String, String) -> Unit,
) {
    var showSheet by remember { mutableStateOf(false) }
    var transposeSteps by rememberSaveable(song.id, song.sourceUrl) { mutableStateOf(0) }
    val transposeSpelling = remember(song.tonality, transposeSteps) {
        ChordTransposer.spellingForTransposedKey(song.tonality, transposeSteps)
    }
    val rawContent = song.rawContent.orEmpty()
    val hasTransposeControls = remember(rawContent) { ChordTransposer.hasChordTags(rawContent) }
    val displayedContent = remember(rawContent, transposeSteps, transposeSpelling) {
        ChordTransposer.formatChordTagLine(rawContent, transposeSteps, transposeSpelling)
    }
    Column(
        Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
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
            }
            HeaderActions(
                sourceUrl = song.sourceUrl,
                title = song.title,
                artist = song.artist,
                isLiked = song.sourceUrl in likedSourceUrls,
                onToggleLike = onToggleLike,
                onOpenSheet = { showSheet = true },
            )
        }
        if (hasTransposeControls) {
            TransposeStepper(
                transposeSteps = transposeSteps,
                onTransposeChange = { transposeSteps = it },
            )
        }
        Text(
            displayedContent,
            fontFamily = FontFamily.Monospace,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
    if (showSheet) {
        AddToPlaylistSheet(
            sourceUrl = song.sourceUrl,
            title = song.title,
            artist = song.artist,
            onDismiss = { showSheet = false },
        )
    }
}

@Composable
private fun ParsedSongContent(
    song: ParsedSongDto,
    fallbackSourceUrl: String?,
    optionsOverride: List<SongTypeOption>?,
    onVariantClick: (SongTypeOption, List<SongTypeOption>) -> Unit,
    likedSourceUrls: Set<String>,
    onToggleLike: (String, String, String) -> Unit,
    chordShapeSheet: ChordShapeSheetUiState?,
    onShowChordShapes: (
        chordName: String,
        tuning: String?,
        sourceUrl: String,
        fallbackShapes: List<ChordShapeDto>,
    ) -> Unit,
    onDismissChordShapes: () -> Unit,
) {
    val effectiveSourceUrl = song.sourceUrl.ifBlank { fallbackSourceUrl.orEmpty() }
    var showSheet by remember { mutableStateOf(false) }
    var transposeSteps by rememberSaveable(song.id, song.sourceUrl) { mutableStateOf(0) }
    val transposeSpelling = remember(song.tonality, transposeSteps) {
        ChordTransposer.spellingForTransposedKey(song.tonality, transposeSteps)
    }
    val hasTransposeControls = remember(song.sections) { song.hasTransposableContent() }
    val onChordClick: (String) -> Unit = { chordName ->
        onShowChordShapes(
            chordName,
            song.tuning,
            effectiveSourceUrl,
            song.chordShapes.findShapesForChord(chordName),
        )
    }
    val sectionRows = remember(song.sections) {
        song.sections.map { section -> section to section.lines.toSongLineDisplayRows() }
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(0.dp)
    ) {
        item {
            SongHeader(
                song = song,
                effectiveSourceUrl = effectiveSourceUrl,
                optionsOverride = optionsOverride,
                onVariantClick = onVariantClick,
                isLiked = effectiveSourceUrl.isNotBlank() && effectiveSourceUrl in likedSourceUrls,
                onToggleLike = onToggleLike,
                onOpenSheet = { showSheet = true },
                transposeSteps = transposeSteps,
                transposeSpelling = transposeSpelling,
                showTransposeControls = hasTransposeControls,
                onTransposeChange = { transposeSteps = it },
            )
        }

        sectionRows.forEach { (section, rows) ->
            item { SectionLabel(section.name) }
            items(rows) { row ->
                when (row) {
                    is SongLineDisplayRow.ChordWithLyrics -> ChordLyricsLineItem(
                        chordLine = row.chordLine,
                        lyricLine = row.lyricLine,
                        transposeSteps = transposeSteps,
                        transposeSpelling = transposeSpelling,
                        onChordClick = onChordClick,
                    )
                    is SongLineDisplayRow.Single -> SongLineItem(
                        line = row.line,
                        transposeSteps = transposeSteps,
                        transposeSpelling = transposeSpelling,
                        onChordClick = onChordClick,
                    )
                }
            }
            item { Spacer(Modifier.height(12.dp)) }
        }

        item { Spacer(Modifier.height(32.dp)) }
    }
    if (showSheet && effectiveSourceUrl.isNotBlank()) {
        AddToPlaylistSheet(
            sourceUrl = effectiveSourceUrl,
            title = song.title,
            artist = song.artist,
            onDismiss = { showSheet = false },
        )
    }
    chordShapeSheet?.let { sheet ->
        ChordShapeSheet(
            state = sheet,
            onDismiss = onDismissChordShapes,
        )
    }
}

@Composable
private fun SongHeader(
    song: ParsedSongDto,
    effectiveSourceUrl: String,
    optionsOverride: List<SongTypeOption>?,
    onVariantClick: (SongTypeOption, List<SongTypeOption>) -> Unit,
    isLiked: Boolean,
    onToggleLike: (String, String, String) -> Unit,
    onOpenSheet: () -> Unit,
    transposeSteps: Int,
    transposeSpelling: NoteSpelling?,
    showTransposeControls: Boolean,
    onTransposeChange: (Int) -> Unit,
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
            Row(verticalAlignment = Alignment.Top) {
                Column(modifier = Modifier.weight(1f)) {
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
                }
                HeaderActions(
                    sourceUrl = effectiveSourceUrl,
                    title = song.title,
                    artist = song.artist,
                    isLiked = isLiked,
                    onToggleLike = onToggleLike,
                    onOpenSheet = onOpenSheet,
                )
            }
            val metaChips = buildList {
                ChordTransposer.transposeKey(song.tonality, transposeSteps, transposeSpelling)
                    ?.takeIf { it.isNotBlank() }
                    ?.let { add("Key  $it") }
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
            if (showSwitcher || metaChips.isNotEmpty() || showTransposeControls) {
                Spacer(Modifier.height(8.dp))
                HeaderChipsRow(
                    metaChips = metaChips,
                    typeOptions = if (showSwitcher) typeOptions else emptyList(),
                    currentType = currentType,
                    onVariantClick = onVariantClick,
                    transposeSteps = transposeSteps,
                    showTransposeControls = showTransposeControls,
                    onTransposeChange = onTransposeChange,
                )
            }
        }
    }
    Spacer(Modifier.height(16.dp))
}

@Composable
private fun HeaderActions(
    sourceUrl: String,
    title: String,
    artist: String,
    isLiked: Boolean,
    onToggleLike: (String, String, String) -> Unit,
    onOpenSheet: () -> Unit,
) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        IconButton(
            onClick = { onToggleLike(sourceUrl, title, artist) },
            enabled = sourceUrl.isNotBlank(),
        ) {
            Icon(
                imageVector = if (isLiked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                contentDescription = if (isLiked) "Unlike" else "Like",
                tint = if (isLiked) MaterialTheme.colorScheme.primary
                       else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        IconButton(
            onClick = onOpenSheet,
            enabled = sourceUrl.isNotBlank(),
        ) {
            Icon(
                imageVector = Icons.Filled.Add,
                contentDescription = "Add to playlist",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HeaderChipsRow(
    metaChips: List<String>,
    typeOptions: List<SongTypeOption>,
    currentType: String?,
    onVariantClick: (SongTypeOption, List<SongTypeOption>) -> Unit,
    transposeSteps: Int,
    showTransposeControls: Boolean,
    onTransposeChange: (Int) -> Unit,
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
        if (showTransposeControls) {
            TransposeStepper(
                transposeSteps = transposeSteps,
                onTransposeChange = onTransposeChange,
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
private fun TransposeStepper(
    transposeSteps: Int,
    onTransposeChange: (Int) -> Unit,
) {
    Surface(
        shape = CircleShape,
        color = MaterialTheme.colorScheme.tertiaryContainer,
        contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 2.dp),
        ) {
            IconButton(
                onClick = {
                    onTransposeChange((transposeSteps - 1).coerceAtLeast(MIN_TRANSPOSE_SEMITONES))
                },
                enabled = transposeSteps > MIN_TRANSPOSE_SEMITONES,
                modifier = Modifier.size(36.dp),
            ) {
                Icon(
                    Icons.Filled.KeyboardArrowDown,
                    contentDescription = "Transpose down",
                    modifier = Modifier.size(18.dp),
                )
            }
            Text(
                text = transposeSteps.labelWithSign(),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.width(28.dp),
            )
            IconButton(
                onClick = {
                    onTransposeChange((transposeSteps + 1).coerceAtMost(MAX_TRANSPOSE_SEMITONES))
                },
                enabled = transposeSteps < MAX_TRANSPOSE_SEMITONES,
                modifier = Modifier.size(36.dp),
            ) {
                Icon(
                    Icons.Filled.KeyboardArrowUp,
                    contentDescription = "Transpose up",
                    modifier = Modifier.size(18.dp),
                )
            }
            if (transposeSteps != 0) {
                IconButton(
                    onClick = { onTransposeChange(0) },
                    modifier = Modifier.size(36.dp),
                ) {
                    Icon(
                        Icons.Filled.Refresh,
                        contentDescription = "Reset transpose",
                        modifier = Modifier.size(18.dp),
                    )
                }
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
private fun SongLineItem(
    line: SongLineDto,
    transposeSteps: Int,
    transposeSpelling: NoteSpelling?,
    onChordClick: (String) -> Unit = {},
) {
    when (line) {
        is ChordLineDto -> ChordLineCanvas(
            line = line,
            transposeSteps = transposeSteps,
            transposeSpelling = transposeSpelling,
            chordTextCenterY = CHORD_TEXT_CENTER_Y,
            onChordClick = onChordClick,
            modifier = Modifier
                .fillMaxWidth()
                .height(CHORD_LINE_SOLO_HEIGHT),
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
                    text = ChordTransposer.formatChordTagLine(
                        line = tabLine,
                        semitones = transposeSteps,
                        spelling = transposeSpelling,
                    ),
                    fontFamily = FontFamily.Monospace,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
        EmptyLineDto -> Spacer(Modifier.height(6.dp))
    }
}

@Composable
private fun ChordLyricsLineItem(
    chordLine: ChordLineDto,
    lyricLine: LyricsLineDto,
    transposeSteps: Int,
    transposeSpelling: NoteSpelling?,
    onChordClick: (String) -> Unit,
) {
    Box(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = lyricLine.text,
            fontFamily = FontFamily.Monospace,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.padding(top = CHORD_LYRIC_TOP_PADDING),
        )
        ChordLineCanvas(
            line = chordLine,
            transposeSteps = transposeSteps,
            transposeSpelling = transposeSpelling,
            chordTextCenterY = CHORD_TEXT_CENTER_Y,
            onChordClick = onChordClick,
            modifier = Modifier.matchParentSize(),
        )
    }
}

@Composable
private fun ChordLineCanvas(
    line: ChordLineDto,
    transposeSteps: Int,
    transposeSpelling: NoteSpelling?,
    chordTextCenterY: Dp,
    onChordClick: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val chordColor = MaterialTheme.colorScheme.primary
    val chordLine = remember(line, transposeSteps, transposeSpelling) {
        buildChordLineLayout(
            line = line,
            transposeSteps = transposeSteps,
            transposeSpelling = transposeSpelling,
        )
    }
    val density = LocalDensity.current
    val chordTextCenterYPx = with(density) { chordTextCenterY.toPx() }
    val horizontalPaddingPx = with(density) { CHORD_HITBOX_HORIZONTAL_PADDING.toPx() }
    val verticalPaddingPx = with(density) { CHORD_HITBOX_VERTICAL_PADDING.toPx() }
    val minWidthPx = with(density) { CHORD_HITBOX_MIN_WIDTH.toPx() }
    val minHeightPx = with(density) { CHORD_HITBOX_MIN_HEIGHT.toPx() }
    val targetGapPx = with(density) { CHORD_HITBOX_GAP.toPx() }
    val textSizePx = with(density) { 14.sp.toPx() }
    val hitTargets = remember(
        chordLine,
        chordTextCenterYPx,
        horizontalPaddingPx,
        verticalPaddingPx,
        minWidthPx,
        minHeightPx,
        targetGapPx,
        textSizePx,
    ) {
        chordLine.toCanvasHitTargets(
            chordTextCenterY = chordTextCenterYPx,
            textSize = textSizePx,
            horizontalPadding = horizontalPaddingPx,
            verticalPadding = verticalPaddingPx,
            minWidth = minWidthPx,
            minHeight = minHeightPx,
            targetGap = targetGapPx,
        )
    }
    Canvas(
        modifier = modifier.pointerInput(hitTargets) {
            detectTapGestures { offset ->
                hitTargets.firstOrNull { it.rect.contains(offset) }
                    ?.let { onChordClick(it.chord) }
            }
        }
    ) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = chordColor.toArgb()
            textSize = textSizePx
            typeface = Typeface.MONOSPACE
            isFakeBoldText = true
        }
        hitTargets.forEach { target ->
            drawContext.canvas.nativeCanvas.drawText(
                target.chord,
                target.textX,
                target.baseline,
                paint,
            )
        }
    }
}

private fun buildChordLineLayout(
    line: ChordLineDto,
    transposeSteps: Int,
    transposeSpelling: NoteSpelling?,
): ChordLineLayout {
    val text = StringBuilder()
    val ranges = mutableListOf<ChordTextRange>()
    line.chords.forEachIndexed { index, cp ->
        val chord = ChordTransposer.transposeChord(cp.chord, transposeSteps, transposeSpelling)
        val position = if (index == 0) {
            cp.position
        } else {
            maxOf(cp.position, text.length + 1)
        }
        while (text.length < position) text.append(' ')
        val start = text.length
        text.append(chord)
        ranges += ChordTextRange(chord = chord, start = start, end = text.length)
    }
    return ChordLineLayout(text = text.toString(), ranges = ranges)
}

private sealed class SongLineDisplayRow {
    data class ChordWithLyrics(
        val chordLine: ChordLineDto,
        val lyricLine: LyricsLineDto,
    ) : SongLineDisplayRow()

    data class Single(val line: SongLineDto) : SongLineDisplayRow()
}

private fun List<SongLineDto>.toSongLineDisplayRows(): List<SongLineDisplayRow> {
    val rows = mutableListOf<SongLineDisplayRow>()
    var index = 0
    while (index < size) {
        val current = this[index]
        val next = getOrNull(index + 1)
        if (current is ChordLineDto && next is LyricsLineDto) {
            rows += SongLineDisplayRow.ChordWithLyrics(current, next)
            index += 2
        } else {
            rows += SongLineDisplayRow.Single(current)
            index += 1
        }
    }
    return rows
}

private data class ChordLineLayout(
    val text: String,
    val ranges: List<ChordTextRange>,
)

private data class ChordTextRange(
    val chord: String,
    val start: Int,
    val end: Int,
)

private data class ChordCanvasHitTarget(
    val chord: String,
    val rect: Rect,
    val textX: Float,
    val baseline: Float,
)

private fun ChordLineLayout.toCanvasHitTargets(
    chordTextCenterY: Float,
    textSize: Float,
    horizontalPadding: Float,
    verticalPadding: Float,
    minWidth: Float,
    minHeight: Float,
    targetGap: Float,
): List<ChordCanvasHitTarget> {
    if (ranges.isEmpty()) return emptyList()
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        this.textSize = textSize
        typeface = Typeface.MONOSPACE
        isFakeBoldText = true
    }
    val charWidth = paint.measureText(" ")
    val metrics = paint.fontMetrics
    val baseline = chordTextCenterY - (metrics.ascent + metrics.descent) / 2f
    val targetHeight = maxOf((metrics.descent - metrics.ascent) + verticalPadding * 2f, minHeight)
    val top = chordTextCenterY - targetHeight / 2f
    val bottom = chordTextCenterY + targetHeight / 2f
    val rawTargets = ranges.map { range ->
        val textX = range.start * charWidth
        val textWidth = paint.measureText(range.chord)
        RawChordCanvasTarget(
            chord = range.chord,
            textX = textX,
            textWidth = textWidth,
            centerX = textX + textWidth / 2f,
        )
    }
    return rawTargets.mapIndexed { index, target ->
        val desiredHalfWidth = maxOf(
            (target.textWidth + horizontalPadding * 2f) / 2f,
            minWidth / 2f,
        )
        val leftLimit = rawTargets.getOrNull(index - 1)?.let { previous ->
            (previous.centerX + target.centerX) / 2f + targetGap / 2f
        } ?: (target.centerX - desiredHalfWidth)
        val rightLimit = rawTargets.getOrNull(index + 1)?.let { next ->
            (target.centerX + next.centerX) / 2f - targetGap / 2f
        } ?: (target.centerX + desiredHalfWidth)
        val availableHalfWidth = minOf(
            desiredHalfWidth,
            (target.centerX - leftLimit).coerceAtLeast(0f),
            (rightLimit - target.centerX).coerceAtLeast(0f),
        )
        val halfWidth = availableHalfWidth.coerceAtLeast(1f)
        ChordCanvasHitTarget(
            chord = target.chord,
            rect = Rect(
                left = target.centerX - halfWidth,
                top = top,
                right = target.centerX + halfWidth,
                bottom = bottom,
            ),
            textX = target.textX,
            baseline = baseline,
        )
    }
}

private data class RawChordCanvasTarget(
    val chord: String,
    val textX: Float,
    val textWidth: Float,
    val centerX: Float,
)

private fun ParsedSongDto.hasTransposableContent(): Boolean =
    sections.any { section ->
        section.lines.any { line ->
            when (line) {
                is ChordLineDto -> line.chords.isNotEmpty()
                is TabBlockDto -> line.lines.any { ChordTransposer.hasChordTags(it) }
                EmptyLineDto,
                is LyricsLineDto -> false
            }
        }
    }

private fun Int.labelWithSign(): String = when {
    this > 0 -> "+$this"
    else -> toString()
}

private fun Map<String, List<ChordShapeDto>>.findShapesForChord(chordName: String): List<ChordShapeDto> {
    this[chordName]?.let { return it }
    val normalized = normalizeChordCatalogName(chordName)
    return entries.firstOrNull { normalizeChordCatalogName(it.key) == normalized }?.value.orEmpty()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChordShapeSheet(
    state: ChordShapeSheetUiState,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var selectedIndex by rememberSaveable(state.requestKey, state.shapes.size) { mutableStateOf(0) }
    LaunchedEffect(state.shapes.size) {
        selectedIndex = selectedIndex.coerceIn(0, state.shapes.lastIndex.coerceAtLeast(0))
    }
    val selectedShape = state.shapes.getOrNull(selectedIndex)
    val selectedShapeDisplay = remember(selectedShape) {
        selectedShape?.toChordShapeDisplay(DEFAULT_CHORD_SHAPE_FRETS)
    }
    val diagramHeight = selectedShapeDisplay?.let { display ->
        (DEFAULT_CHORD_TOP_PADDING_DP + display.fretCount.toFloat() * DEFAULT_CHORD_FRET_GAP_DP + 28f).dp
    } ?: 220.dp

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 24.dp, end = 24.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Box(
                modifier = Modifier.fillMaxWidth(),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = state.chordName,
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (state.isLoading) {
                    CircularProgressIndicator(
                        modifier = Modifier
                            .align(Alignment.CenterEnd)
                            .size(20.dp),
                        strokeWidth = 2.dp,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }

            if (selectedShape != null && selectedShapeDisplay != null) {
                ChordShapeDiagram(
                    display = selectedShapeDisplay,
                    stringGap = DEFAULT_CHORD_STRING_GAP_DP.dp,
                    fretGap = DEFAULT_CHORD_FRET_GAP_DP.dp,
                    topPadding = DEFAULT_CHORD_TOP_PADDING_DP.dp,
                    dotRadius = DEFAULT_CHORD_DOT_RADIUS_DP.dp,
                    fretStrokeWidth = DEFAULT_CHORD_FRET_STROKE_DP.dp,
                    stringStrokeWidth = DEFAULT_CHORD_STRING_STROKE_DP.dp,
                    fretShade = DEFAULT_CHORD_FRET_SHADE,
                    stringShade = DEFAULT_CHORD_STRING_SHADE,
                    nutStrokeWidth = DEFAULT_CHORD_NUT_STROKE_DP.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(diagramHeight),
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    IconButton(
                        onClick = { selectedIndex = (selectedIndex - 1).coerceAtLeast(0) },
                        enabled = selectedIndex > 0,
                    ) {
                        Icon(
                            Icons.Filled.KeyboardArrowLeft,
                            contentDescription = "Previous shape",
                        )
                    }
                    Text(
                        text = "${selectedIndex + 1} / ${state.shapes.size}",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 18.dp),
                    )
                    IconButton(
                        onClick = { selectedIndex = (selectedIndex + 1).coerceAtMost(state.shapes.lastIndex) },
                        enabled = selectedIndex < state.shapes.lastIndex,
                    ) {
                        Icon(
                            Icons.Filled.KeyboardArrowRight,
                            contentDescription = "Next shape",
                        )
                    }
                }
            } else {
                Text(
                    text = state.error ?: "No shape data for this chord yet",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

private fun shadeLineColor(
    base: Color,
    paleTarget: Color,
    darkTarget: Color,
    shadePercent: Float,
): Color {
    val clamped = shadePercent.coerceIn(-50f, 50f)
    return if (clamped >= 0f) {
        base.blendToward(paleTarget, clamped / 100f)
    } else {
        base.blendToward(darkTarget, -clamped / 100f)
    }
}

private fun Color.blendToward(target: Color, amount: Float): Color {
    val t = amount.coerceIn(0f, 1f)
    return Color(
        red = red + (target.red - red) * t,
        green = green + (target.green - green) * t,
        blue = blue + (target.blue - blue) * t,
        alpha = alpha + (target.alpha - alpha) * t,
    )
}

internal data class ChordShapeDisplay(
    val frets: List<Int>,
    val fingers: List<Int>,
    val baseFret: Int,
    val fretCount: Int,
    val barres: List<ChordShapeBarre>,
)

internal data class ChordShapeBarre(
    val fret: Int,
    val startString: Int,
    val endString: Int,
)

internal fun ChordShapeDto.toChordShapeDisplay(minFretCount: Int): ChordShapeDisplay {
    val fretsBassToTreble = frets.asReversed()
    val fingersBassToTreble = frets.indices.reversed().map { sourceIndex ->
        fingers.getOrNull(sourceIndex) ?: 0
    }
    val positiveFrets = fretsBassToTreble.filter { it > 0 }
    val baseFret = when {
        fret > 1 -> fret
        positiveFrets.any { it > DEFAULT_CHORD_SHAPE_FRETS } -> positiveFrets.minOrNull() ?: 1
        else -> 1
    }
    val displayedFrets = fretsBassToTreble.map { fret ->
        if (fret > 0 && baseFret > 1) fret - baseFret + 1 else fret
    }
    val fretCount = (displayedFrets.filter { it > 0 }.maxOrNull() ?: minFretCount)
        .coerceAtLeast(minFretCount)
        .coerceAtMost(MAX_AUTO_CHORD_SHAPE_FRETS)
    return ChordShapeDisplay(
        frets = displayedFrets,
        fingers = fingersBassToTreble,
        baseFret = baseFret,
        fretCount = fretCount,
        barres = toDisplayedBarres(baseFret = baseFret, fretCount = fretCount),
    )
}

private fun ChordShapeDto.toDisplayedBarres(baseFret: Int, fretCount: Int): List<ChordShapeBarre> {
    val stringCount = frets.size
    if (stringCount == 0) return emptyList()
    return listCapos.mapNotNull { capo ->
        val sourceFret = capo.intProperty("fret") ?: return@mapNotNull null
        val sourceStart = capo.intProperty("startString") ?: return@mapNotNull null
        val sourceEnd = capo.intProperty("lastString") ?: return@mapNotNull null
        val displayFret = if (sourceFret > 0 && baseFret > 1) sourceFret - baseFret + 1 else sourceFret
        if (displayFret !in 1..fretCount) return@mapNotNull null

        val displayStart = stringCount - 1 - sourceStart
        val displayEnd = stringCount - 1 - sourceEnd
        if (displayStart !in 0 until stringCount || displayEnd !in 0 until stringCount) {
            return@mapNotNull null
        }
        ChordShapeBarre(
            fret = displayFret,
            startString = minOf(displayStart, displayEnd),
            endString = maxOf(displayStart, displayEnd),
        )
    }
}

private fun JsonElement.intProperty(name: String): Int? =
    ((this as? JsonObject)?.get(name) as? JsonPrimitive)?.intOrNull

@Composable
private fun ChordShapeDiagram(
    display: ChordShapeDisplay,
    modifier: Modifier = Modifier,
    stringGap: Dp,
    fretGap: Dp,
    topPadding: Dp,
    dotRadius: Dp,
    fretStrokeWidth: Dp,
    stringStrokeWidth: Dp,
    fretShade: Float,
    stringShade: Float,
    nutStrokeWidth: Dp,
) {
    val baseLineColor = MaterialTheme.colorScheme.outline
    val paleLineColor = MaterialTheme.colorScheme.surface
    val darkLineColor = MaterialTheme.colorScheme.onSurface
    val stringColor = shadeLineColor(baseLineColor, paleLineColor, darkLineColor, stringShade)
    val fretColor = shadeLineColor(baseLineColor, paleLineColor, darkLineColor, fretShade)
    val nutColor = MaterialTheme.colorScheme.onSurface
    val dotColor = MaterialTheme.colorScheme.primary
    val dotLabelColor = MaterialTheme.colorScheme.onPrimary
    val labelColor = MaterialTheme.colorScheme.onSurfaceVariant

    Canvas(modifier = modifier) {
        val stringCount = display.frets.size.coerceAtLeast(1)
        val fretCount = display.fretCount
        val requestedGridWidth = stringGap.toPx() * (stringCount - 1)
        val horizontalPadding = 20.dp.toPx()
        val availableWidth = (size.width - horizontalPadding * 2f).coerceAtLeast(0f)
        val gridWidth = if (stringCount > 1) {
            minOf(requestedGridWidth, availableWidth)
        } else {
            0f
        }
        val left = (size.width - gridWidth) / 2f
        val right = left + gridWidth
        val top = topPadding.toPx()
        val fretGapPx = fretGap.toPx()
        val bottom = top + fretGapPx * fretCount
        val stringGapPx = if (stringCount > 1) gridWidth / (stringCount - 1) else 0f
        val fretStroke = fretStrokeWidth.toPx()
        val stringStroke = stringStrokeWidth.toPx()
        val nutStroke = nutStrokeWidth.toPx()

        for (index in 1..fretCount) {
            val y = top + index * fretGapPx
            drawLine(
                color = fretColor,
                start = Offset(left, y),
                end = Offset(right, y),
                strokeWidth = fretStroke,
            )
        }

        repeat(stringCount) { index ->
            val x = if (stringCount > 1) left + index * stringGapPx else size.width / 2f
            drawLine(
                color = stringColor,
                start = Offset(x, top),
                end = Offset(x, bottom),
                strokeWidth = stringStroke,
            )
        }

        drawLine(
            color = nutColor,
            start = Offset(left, top),
            end = Offset(right, top),
            strokeWidth = nutStroke,
        )

        val markerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = labelColor.toArgb()
            textAlign = Paint.Align.CENTER
            textSize = 13.sp.toPx()
            typeface = Typeface.DEFAULT_BOLD
        }
        val basePaint = Paint(markerPaint).apply {
            textAlign = Paint.Align.RIGHT
            textSize = 12.sp.toPx()
        }
        val dotLabelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = dotLabelColor.toArgb()
            textAlign = Paint.Align.CENTER
            textSize = 11.sp.toPx()
            typeface = Typeface.DEFAULT_BOLD
        }

        if (display.baseFret > 1) {
            drawContext.canvas.nativeCanvas.drawText(
                display.baseFret.toString(),
                left - 10.dp.toPx(),
                top + fretGapPx * 0.65f,
                basePaint,
            )
        }

        val dotRadiusPx = dotRadius.toPx()
        display.barres.forEach { barre ->
            val startX = if (stringCount > 1) left + barre.startString * stringGapPx else size.width / 2f
            val endX = if (stringCount > 1) left + barre.endString * stringGapPx else size.width / 2f
            val y = top + (barre.fret - 0.5f) * fretGapPx
            drawRoundRect(
                color = dotColor,
                topLeft = Offset(startX - dotRadiusPx, y - dotRadiusPx),
                size = Size(endX - startX + dotRadiusPx * 2f, dotRadiusPx * 2f),
                cornerRadius = CornerRadius(dotRadiusPx, dotRadiusPx),
            )
        }

        display.frets.forEachIndexed { index, fret ->
            val x = if (stringCount > 1) left + index * stringGapPx else size.width / 2f
            when {
                fret < 0 -> drawContext.canvas.nativeCanvas.drawText(
                    "X",
                    x,
                    top - 12.dp.toPx(),
                    markerPaint,
                )
                fret == 0 -> drawContext.canvas.nativeCanvas.drawText(
                    "O",
                    x,
                    top - 12.dp.toPx(),
                    markerPaint,
                )
                fret in 1..fretCount -> {
                    if (display.hasBarreAt(index, fret)) return@forEachIndexed
                    val y = top + (fret - 0.5f) * fretGapPx
                    drawCircle(
                        color = dotColor,
                        radius = dotRadiusPx,
                        center = Offset(x, y),
                    )
                    display.fingers.getOrNull(index)?.takeIf { it > 0 }?.let { finger ->
                        val textY = y - (dotLabelPaint.ascent() + dotLabelPaint.descent()) / 2f
                        drawContext.canvas.nativeCanvas.drawText(
                            finger.toString(),
                            x,
                            textY,
                            dotLabelPaint,
                        )
                    }
                }
            }
        }
    }
}

private fun ChordShapeDisplay.hasBarreAt(stringIndex: Int, fret: Int): Boolean =
    barres.any { barre ->
        fret == barre.fret && stringIndex in barre.startString..barre.endString
    }
