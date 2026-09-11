package com.raziber.chordsapp.ui.screen.playlist

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.raziber.chordsapp.domain.model.PLAYLIST_KIND_LIKED
import com.raziber.chordsapp.domain.model.Playlist
import com.raziber.chordsapp.domain.model.SYNTHETIC_LIKED_ID
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.ui.components.PlaylistCover
import com.raziber.chordsapp.ui.components.SongLikeButton
import com.raziber.chordsapp.ui.components.SongListItem
import com.raziber.chordsapp.ui.screen.addtoplaylist.AddToPlaylistSheet
import kotlinx.coroutines.launch

@Composable
fun PlaylistDetailScreen(
    state: PlaylistDetailUiState,
    likedSourceUrls: Set<String>,
    onBack: () -> Unit,
    onSongClick: (Song) -> Unit,
    onToggleLike: (sourceUrl: String, title: String, artist: String) -> Unit,
    onRenamePlaylist: (String) -> Unit,
    onDeletePlaylist: () -> Unit,
    onConfirmRemove: suspend (Song) -> Unit,
    onUndoRemove: suspend (Song) -> Unit,
) {
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    var showRename by remember { mutableStateOf(false) }
    var showDelete by remember { mutableStateOf(false) }
    var sheetTarget by remember { mutableStateOf<Song?>(null) }

    Box(modifier = Modifier.fillMaxSize()) {
        when {
            state.playlist == null && state.isLoading -> Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) { CircularProgressIndicator(color = MaterialTheme.colorScheme.primary) }

            state.playlist == null -> Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    "Playlist not found",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            else -> {
                val playlist = state.playlist
                val isLiked = playlist.kind == PLAYLIST_KIND_LIKED
                val isSynthetic = playlist.id == SYNTHETIC_LIKED_ID

                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = 32.dp),
                ) {
                    item {
                        Header(
                            playlist = playlist,
                            itemCount = state.items.size,
                            showOverflow = !isSynthetic && !isLiked,
                            onBack = onBack,
                            onRename = { showRename = true },
                            onDelete = { showDelete = true },
                        )
                    }

                    if (state.items.isEmpty()) {
                        item {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 32.dp, vertical = 48.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = "No songs yet — like a song or add from any song page.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    textAlign = TextAlign.Center,
                                )
                            }
                        }
                    } else {
                        items(state.items, key = { it.id }) { song ->
                            SwipeableSongRow(
                                song = song,
                                isLiked = song.sourceUrl.isNotBlank() && song.sourceUrl in likedSourceUrls,
                                onClick = { onSongClick(song) },
                                onLongClick = { sheetTarget = song },
                                onToggleLike = {
                                    onToggleLike(song.sourceUrl, song.title, song.artist)
                                },
                                onRemove = {
                                    scope.launch {
                                        onConfirmRemove(song)
                                        val result = snackbarHostState.showSnackbar(
                                            message = "Removed",
                                            actionLabel = "Undo",
                                            duration = SnackbarDuration.Short,
                                        )
                                        if (result == SnackbarResult.ActionPerformed) {
                                            onUndoRemove(song)
                                        }
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }

        SnackbarHost(
            hostState = snackbarHostState,
            modifier = Modifier.align(Alignment.BottomCenter),
        )
    }

    if (showRename) {
        val current = state.playlist
        if (current != null) {
            RenamePlaylistDialog(
                initialName = current.name,
                onDismiss = { showRename = false },
                onConfirm = { name ->
                    onRenamePlaylist(name)
                    showRename = false
                },
            )
        }
    }

    if (showDelete) {
        val current = state.playlist
        if (current != null) {
            AlertDialog(
                onDismissRequest = { showDelete = false },
                title = { Text("Delete \"${current.name}\"?") },
                text = { Text("Songs stay in your Liked.") },
                confirmButton = {
                    TextButton(onClick = {
                        showDelete = false
                        onDeletePlaylist()
                        onBack()
                    }) { Text("Delete") }
                },
                dismissButton = {
                    TextButton(onClick = { showDelete = false }) { Text("Cancel") }
                },
            )
        }
    }

    sheetTarget?.let { target ->
        AddToPlaylistSheet(
            sourceUrl = target.sourceUrl,
            title = target.title,
            artist = target.artist,
            onDismiss = { sheetTarget = null },
        )
    }
}

@Composable
private fun Header(
    playlist: Playlist,
    itemCount: Int,
    showOverflow: Boolean,
    onBack: () -> Unit,
    onRename: () -> Unit,
    onDelete: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 8.dp),
    ) {
        IconButton(
            onClick = onBack,
            modifier = Modifier.align(Alignment.TopStart),
        ) {
            Icon(
                Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = "Back",
                tint = MaterialTheme.colorScheme.onSurface,
            )
        }
        if (showOverflow) {
            HeaderOverflowMenu(
                onRename = onRename,
                onDelete = onDelete,
                modifier = Modifier.align(Alignment.TopEnd),
            )
        }
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 48.dp, bottom = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            PlaylistCover(playlist = playlist, size = 120.dp, cornerRadius = 12.dp)
            Spacer(Modifier.height(4.dp))
            Text(
                text = playlist.name,
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = if (itemCount == 1) "1 song" else "$itemCount songs",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun HeaderOverflowMenu(
    onRename: () -> Unit,
    onDelete: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var expanded by remember { mutableStateOf(false) }
    Box(modifier = modifier) {
        IconButton(onClick = { expanded = true }) {
            Icon(
                Icons.Filled.MoreVert,
                contentDescription = "More",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
        ) {
            DropdownMenuItem(
                text = { Text("Rename") },
                onClick = {
                    expanded = false
                    onRename()
                },
            )
            DropdownMenuItem(
                text = { Text("Delete") },
                onClick = {
                    expanded = false
                    onDelete()
                },
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SwipeableSongRow(
    song: Song,
    isLiked: Boolean,
    onClick: () -> Unit,
    onLongClick: () -> Unit,
    onToggleLike: () -> Unit,
    onRemove: () -> Unit,
) {
    var removed by remember(song.id) { mutableStateOf(false) }
    val dismissState = rememberSwipeToDismissBoxState(
        confirmValueChange = { value ->
            if (value == SwipeToDismissBoxValue.EndToStart && !removed) {
                removed = true
                onRemove()
                true
            } else false
        },
    )
    SwipeToDismissBox(
        state = dismissState,
        enableDismissFromStartToEnd = false,
        enableDismissFromEndToStart = true,
        backgroundContent = { SwipeDeleteBackground() },
    ) {
        SongListItem(
            title = song.title,
            subtitle = song.artist,
            coverUrl = song.albumCoverUrl,
            artistCoverUrl = song.artistCoverUrl,
            artistName = song.artist,
            onClick = onClick,
            onLongClick = onLongClick,
            modifier = Modifier.background(MaterialTheme.colorScheme.background),
            trailing = {
                SongMetadataMenu(votes = song.votes)
                SongLikeButton(
                    isLiked = isLiked,
                    enabled = song.sourceUrl.isNotBlank(),
                    onClick = onToggleLike,
                )
            },
        )
    }
}

@Composable
private fun SongMetadataMenu(votes: Int?) {
    val voteCount = votes?.takeIf { it > 0 } ?: return
    var expanded by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { expanded = true }) {
            Icon(
                Icons.Filled.MoreVert,
                contentDescription = "Song details",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
        ) {
            Text(
                text = "$voteCount votes",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
        }
    }
}

@Composable
private fun SwipeDeleteBackground() {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.errorContainer)
            .padding(horizontal = 24.dp),
        contentAlignment = Alignment.CenterEnd,
    ) {
        Icon(
            Icons.Filled.Delete,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onErrorContainer,
        )
    }
}

@Composable
private fun RenamePlaylistDialog(
    initialName: String,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit,
) {
    var text by remember { mutableStateOf(initialName) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Rename playlist") },
        text = {
            OutlinedTextField(
                value = text,
                onValueChange = { text = it },
                singleLine = true,
            )
        },
        confirmButton = {
            TextButton(
                enabled = text.isNotBlank() && text.trim() != initialName,
                onClick = { onConfirm(text.trim()) },
            ) { Text("Save") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}
