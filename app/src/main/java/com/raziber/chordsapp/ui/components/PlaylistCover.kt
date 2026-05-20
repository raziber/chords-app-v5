package com.raziber.chordsapp.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.raziber.chordsapp.domain.model.PLAYLIST_KIND_LIKED
import com.raziber.chordsapp.domain.model.Playlist

// Shared cover renderer so every playlist surface (library row, detail header,
// add-to-playlist sheet) reads the same source of truth: `Playlist.coverUrls`.
// Liked Songs always renders as a heart icon regardless of its songs.
@Composable
fun PlaylistCover(
    playlist: Playlist,
    size: Dp,
    cornerRadius: Dp = (size.value / 7f).dp,
) {
    val shape = RoundedCornerShape(cornerRadius)
    val isLiked = playlist.kind == PLAYLIST_KIND_LIKED
    val urls = playlist.coverUrls

    when {
        isLiked -> EmptyCover(
            size = size,
            shape = shape,
            bg = MaterialTheme.colorScheme.primaryContainer,
            iconTint = MaterialTheme.colorScheme.onPrimaryContainer,
            icon = { tint, iconSize ->
                Icon(
                    imageVector = Icons.Filled.Favorite,
                    contentDescription = null,
                    tint = tint,
                    modifier = Modifier.size(iconSize),
                )
            },
        )
        urls.isEmpty() -> EmptyCover(
            size = size,
            shape = shape,
            bg = MaterialTheme.colorScheme.secondaryContainer,
            iconTint = MaterialTheme.colorScheme.onSecondaryContainer,
            icon = { tint, iconSize ->
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.List,
                    contentDescription = null,
                    tint = tint,
                    modifier = Modifier.size(iconSize),
                )
            },
        )
        urls.size < 4 -> AsyncImage(
            model = urls.first(),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .size(size)
                .clip(shape),
        )
        else -> Column(
            modifier = Modifier
                .size(size)
                .clip(shape),
            verticalArrangement = Arrangement.spacedBy(1.dp),
        ) {
            Row(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(1.dp),
            ) {
                Tile(urls[0], Modifier.weight(1f).fillMaxSize())
                Tile(urls[1], Modifier.weight(1f).fillMaxSize())
            }
            Row(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(1.dp),
            ) {
                Tile(urls[2], Modifier.weight(1f).fillMaxSize())
                Tile(urls[3], Modifier.weight(1f).fillMaxSize())
            }
        }
    }
}

@Composable
private fun Tile(url: String, modifier: Modifier) {
    AsyncImage(
        model = url,
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = modifier,
    )
}

@Composable
private fun EmptyCover(
    size: Dp,
    shape: RoundedCornerShape,
    bg: androidx.compose.ui.graphics.Color,
    iconTint: androidx.compose.ui.graphics.Color,
    icon: @Composable (tint: androidx.compose.ui.graphics.Color, iconSize: Dp) -> Unit,
) {
    Box(
        modifier = Modifier
            .size(size)
            .clip(shape)
            .background(bg),
        contentAlignment = Alignment.Center,
    ) {
        icon(iconTint, (size.value / 2f).dp)
    }
}
