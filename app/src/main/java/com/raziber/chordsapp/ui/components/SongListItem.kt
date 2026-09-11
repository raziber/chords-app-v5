package com.raziber.chordsapp.ui.components

import android.net.Uri
import android.util.Log
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import java.util.Locale

private const val ARTWORK_LOG_TAG = "Artwork"

/**
 * Single song row used wherever the app lists songs (search results,
 * playlist detail, ...). Layout: cover · title/subtitle · optional trailing
 * actions. Callers tailor the trailing slot to their context (e.g. metadata
 * menus, hearts).
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun SongListItem(
    title: String,
    subtitle: String,
    coverUrl: String?,
    artistCoverUrl: String? = null,
    artistName: String = subtitle,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    onLongClick: (() -> Unit)? = null,
    trailing: @Composable RowScope.() -> Unit = {},
) {
    val rowModifier = modifier
        .fillMaxWidth()
        .let {
            if (onLongClick != null) {
                it.combinedClickable(onClick = onClick, onLongClick = onLongClick)
            } else {
                it.clickable(onClick = onClick)
            }
        }
        .padding(horizontal = 16.dp, vertical = 8.dp)

    Row(
        modifier = rowModifier,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SongCover(albumCoverUrl = coverUrl, artistCoverUrl = artistCoverUrl, artistName = artistName)
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (subtitle.isNotEmpty()) {
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        trailing()
    }
}

@Composable
private fun SongCover(albumCoverUrl: String?, artistCoverUrl: String?, artistName: String) {
    val shape = RoundedCornerShape(6.dp)
    val album = albumCoverUrl?.takeIf { it.isNotBlank() }
    val artist = artistCoverUrl?.takeIf { it.isNotBlank() }
    var activeUrl by remember(album, artist) { mutableStateOf(album ?: artist) }
    if (activeUrl == null) {
        Box(
            modifier = Modifier
                .size(48.dp)
                .clip(shape)
                .background(MaterialTheme.colorScheme.secondaryContainer),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = artworkInitials(artistName),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSecondaryContainer,
            )
        }
    } else {
        AsyncImage(
            model = activeUrl,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            onError = {
                val failedUrl = activeUrl
                val source = if (failedUrl == album) "album" else "artist"
                val host = failedUrl?.let { value -> runCatching { Uri.parse(value).host }.getOrNull() }.orEmpty()
                Log.w(ARTWORK_LOG_TAG, "Failed to load $source artwork${if (host.isBlank()) "" else " from $host"}")
                activeUrl = if (failedUrl == album && artist != null) artist else null
            },
            modifier = Modifier
                .size(48.dp)
                .clip(shape),
        )
    }
}

internal fun artworkInitials(artistName: String): String = artistName
    .trim()
    .split(Regex("\\s+"))
    .filter { it.isNotEmpty() }
    .take(2)
    .joinToString("") { it.first().uppercaseChar().toString() }
    .ifBlank { "?" }
    .uppercase(Locale.ROOT)

/** Heart button shared across song rows. Disabled when there's no source url to like. */
@Composable
fun SongLikeButton(
    isLiked: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    IconButton(onClick = onClick, enabled = enabled) {
        Icon(
            imageVector = if (isLiked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
            contentDescription = if (isLiked) "Unlike" else "Like",
            tint = if (isLiked) MaterialTheme.colorScheme.primary
                   else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
