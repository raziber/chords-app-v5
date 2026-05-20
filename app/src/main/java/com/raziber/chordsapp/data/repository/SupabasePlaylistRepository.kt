package com.raziber.chordsapp.data.repository

import com.raziber.chordsapp.data.auth.SupabaseClientProvider
import com.raziber.chordsapp.data.local.LibraryCoverRow
import com.raziber.chordsapp.data.local.PlaylistDao
import com.raziber.chordsapp.data.local.PlaylistEntity
import com.raziber.chordsapp.data.local.PlaylistItemDao
import com.raziber.chordsapp.data.local.PlaylistItemEntity
import com.raziber.chordsapp.data.local.SongDao
import com.raziber.chordsapp.data.local.toDomain
import com.raziber.chordsapp.data.local.toEntity
import com.raziber.chordsapp.data.remote.PlaylistDto
import com.raziber.chordsapp.data.remote.PlaylistInsertDto
import com.raziber.chordsapp.data.remote.PlaylistItemDto
import com.raziber.chordsapp.data.remote.PlaylistItemInsertDto
import com.raziber.chordsapp.data.remote.PlaylistRenameDto
import com.raziber.chordsapp.data.remote.SongDto
import com.raziber.chordsapp.data.remote.toEntity
import com.raziber.chordsapp.domain.model.PLAYLIST_KIND_LIKED
import com.raziber.chordsapp.domain.model.PLAYLIST_KIND_USER
import com.raziber.chordsapp.domain.model.Playlist
import com.raziber.chordsapp.domain.model.PlaylistRow
import com.raziber.chordsapp.domain.model.SYNTHETIC_LIKED_ID
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.repository.PlaylistRepository
import com.raziber.chordsapp.domain.repository.SongRepository
import io.github.jan.supabase.gotrue.auth
import io.github.jan.supabase.postgrest.from
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.ExperimentalCoroutinesApi
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class SupabasePlaylistRepository @Inject constructor(
    private val supabaseClientProvider: SupabaseClientProvider,
    private val playlistDao: PlaylistDao,
    private val playlistItemDao: PlaylistItemDao,
    private val songDao: SongDao,
    private val songRepository: SongRepository,
    private val hydrationQueue: SongHydrationQueue,
) : PlaylistRepository {

    private val client get() = supabaseClientProvider.client

    private fun currentUserId(): String? = client.auth.currentUserOrNull()?.id

    private fun requireUserId(): String =
        currentUserId() ?: throw IllegalStateException("not signed in")

    override fun observePlaylists(): Flow<List<Playlist>> = flow {
        val userId = currentUserId()
        if (userId == null) {
            emit(emptyList())
            return@flow
        }
        // Synthetic Liked row keeps the Liked card visible from first frame, even
        // when no real row exists yet on Supabase. Once syncFromRemote() or a like
        // action materializes the real row, observePlaylistsForUser emits it and
        // we drop the synthetic one.
        val combined = combine(
            playlistDao.observePlaylistsForUser(userId),
            playlistItemDao.observeLibraryCovers(userId),
        ) { rows, covers ->
            val coversByPlaylist = covers.groupBy { it.playlistId }
            val real = rows.map { it.toDomain().withCovers(coversByPlaylist[it.id].orEmpty()) }
            val hasRealLiked = real.any { it.kind == PLAYLIST_KIND_LIKED }
            val liked = if (hasRealLiked) {
                real.first { it.kind == PLAYLIST_KIND_LIKED }
            } else {
                Playlist(
                    id = SYNTHETIC_LIKED_ID,
                    userId = userId,
                    name = "Liked Songs",
                    kind = PLAYLIST_KIND_LIKED,
                    createdAt = Long.MAX_VALUE,
                    updatedAt = Long.MAX_VALUE,
                )
            }
            val userRows = real.filter { it.kind != PLAYLIST_KIND_LIKED }
                .sortedByDescending { it.updatedAt }
            listOf(liked) + userRows
        }
        emitAll(combined)
    }

    override fun observePlaylist(playlistId: String): Flow<Playlist?> {
        if (playlistId == SYNTHETIC_LIKED_ID) {
            val synthetic = Playlist(
                id = SYNTHETIC_LIKED_ID,
                userId = currentUserId().orEmpty(),
                name = "Liked Songs",
                kind = PLAYLIST_KIND_LIKED,
                createdAt = Long.MAX_VALUE,
                updatedAt = Long.MAX_VALUE,
            )
            return flowOf(synthetic)
        }
        return combine(
            playlistDao.observeById(playlistId),
            playlistItemDao.observeCoversForPlaylist(playlistId),
        ) { entity, covers ->
            entity?.toDomain()?.withCovers(covers)
        }
    }

    override fun observePlaylistItems(playlistId: String): Flow<List<Song>> {
        if (playlistId == SYNTHETIC_LIKED_ID) return flowOf(emptyList())
        return playlistItemDao.observeItems(playlistId).map { rows -> rows.map { it.toDomain() } }
    }

    override fun observeLibraryRows(): Flow<List<PlaylistRow>> {
        val userId = currentUserId() ?: return flowOf(emptyList())
        return combine(
            observePlaylists(),
            playlistItemDao.observeLibraryCounts(userId),
        ) { playlists, counts ->
            val countById = counts.associate { it.playlistId to it.songCount }
            playlists.map { playlist ->
                PlaylistRow(playlist = playlist, songCount = countById[playlist.id] ?: 0)
            }
        }
    }

    // Liked Songs is always rendered as a heart icon regardless of song covers,
    // so the repo strips its covers up front rather than relying on every UI to
    // remember the rule.
    private fun Playlist.withCovers(covers: List<LibraryCoverRow>): Playlist {
        if (kind == PLAYLIST_KIND_LIKED) return copy(coverUrls = emptyList())
        val urls = covers.mapNotNull { it.albumCoverUrl }.distinct().take(4)
        return copy(coverUrls = urls)
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    override fun observeLikedSourceUrls(): Flow<Set<String>> {
        val userId = currentUserId() ?: return flowOf(emptySet())
        // Re-derive the Liked id every time the user's playlist set changes so
        // a row created by toggleLike() flips heart-state subscribers without
        // needing them to resubscribe.
        return playlistDao.observePlaylistsForUser(userId)
            .map { rows -> rows.firstOrNull { it.kind == PLAYLIST_KIND_LIKED }?.id }
            .distinctUntilChanged()
            .flatMapLatest { likedId ->
                if (likedId == null) flowOf(emptySet())
                else songDao.observeLikedSourceUrls(likedId).map { it.toSet() }
            }
    }

    override fun observeSongPlaylistMembership(sourceUrl: String): Flow<Set<String>> =
        songDao.observePlaylistIdsForSourceUrl(sourceUrl).map { it.toSet() }

    override suspend fun createPlaylist(name: String): Playlist {
        val userId = requireUserId()
        val dto = PlaylistInsertDto(
            id = UUID.randomUUID().toString(),
            userId = userId,
            name = name,
            kind = PLAYLIST_KIND_USER,
        )
        val saved = client.from("playlists")
            .insert(dto) { select() }
            .decodeSingle<PlaylistDto>()
        val entity = saved.toEntity()
        playlistDao.upsert(entity)
        return entity.toDomain()
    }

    override suspend fun renamePlaylist(id: String, name: String) {
        if (id == SYNTHETIC_LIKED_ID) return
        val local = playlistDao.getById(id)
        if (local?.kind == PLAYLIST_KIND_LIKED) return
        val saved = client.from("playlists")
            .update(PlaylistRenameDto(name)) {
                select()
                filter { eq("id", id) }
            }
            .decodeSingle<PlaylistDto>()
        playlistDao.upsert(saved.toEntity())
    }

    override suspend fun deletePlaylist(id: String) {
        if (id == SYNTHETIC_LIKED_ID) return
        val local = playlistDao.getById(id)
        if (local?.kind == PLAYLIST_KIND_LIKED) return
        client.from("playlists").delete { filter { eq("id", id) } }
        playlistDao.deleteById(id)
    }

    override suspend fun addSongToPlaylist(
        playlistId: String,
        sourceUrl: String,
        title: String,
        artist: String,
    ) {
        val realPlaylistId = resolvePlaylistId(playlistId)
        val song = songRepository.upsertStub(sourceUrl, title, artist)
        // Idempotent upsert: the composite (playlist_id, song_id) PK rejects
        // dups; ignoreDuplicates collapses re-adds into a no-op so concurrent
        // tabs don't fight each other.
        client.from("playlist_items").upsert(
            PlaylistItemInsertDto(realPlaylistId, song.id),
            onConflict = "playlist_id,song_id",
            ignoreDuplicates = true,
        )
        playlistItemDao.upsert(
            PlaylistItemEntity(
                playlistId = realPlaylistId,
                songId = song.id,
                addedAt = System.currentTimeMillis(),
            )
        )
        if (song.rawContent == null) hydrationQueue.enqueue(sourceUrl)
    }

    override suspend fun removeSongFromPlaylist(playlistId: String, songId: String) {
        if (playlistId == SYNTHETIC_LIKED_ID) return
        client.from("playlist_items").delete {
            filter {
                eq("playlist_id", playlistId)
                eq("song_id", songId)
            }
        }
        playlistItemDao.delete(playlistId, songId)
    }

    override suspend fun toggleLike(sourceUrl: String, title: String, artist: String) {
        val userId = requireUserId()
        val liked = getOrCreateLiked(userId)
        val existingSong = songDao.getBySourceUrl(sourceUrl)
        if (existingSong != null && playlistItemDao.isInPlaylist(liked.id, existingSong.id)) {
            removeSongFromPlaylist(liked.id, existingSong.id)
        } else {
            addSongToPlaylist(liked.id, sourceUrl, title, artist)
        }
    }

    override suspend fun syncFromRemote() {
        val userId = currentUserId() ?: return

        val remotePlaylists = client.from("playlists")
            .select { filter { eq("user_id", userId) } }
            .decodeList<PlaylistDto>()
        val remoteEntities = remotePlaylists.map { it.toEntity() }
        val remoteIds = remoteEntities.map { it.id }.toSet()

        val localIds = playlistDao.getIdsForUser(userId).toSet()
        (localIds - remoteIds).forEach { playlistDao.deleteById(it) }
        playlistDao.upsertAll(remoteEntities)

        if (remoteIds.isEmpty()) return

        val remoteItems = client.from("playlist_items")
            .select { filter { isIn("playlist_id", remoteIds.toList()) } }
            .decodeList<PlaylistItemDto>()

        // Songs must land in Room before items so the playlist_items.song_id FK
        // doesn't reject the upsert. Earlier ordering wiped items silently.
        val songIds = remoteItems.map { it.songId }.distinct()
        if (songIds.isNotEmpty()) {
            val songs = client.from("songs")
                .select { filter { isIn("id", songIds) } }
                .decodeList<SongDto>()
            songDao.insertAll(songs.map { it.toEntity() })
        }

        val itemsByPlaylist = remoteItems.groupBy { it.playlistId }
        itemsByPlaylist.forEach { (playlistId, items) ->
            playlistItemDao.replaceForPlaylist(playlistId, items.map { it.toEntity() })
        }
        (remoteIds - itemsByPlaylist.keys).forEach { playlistItemDao.replaceForPlaylist(it, emptyList()) }
    }

    override suspend fun clearLocal() {
        playlistItemDao.deleteAll()
        playlistDao.deleteAll()
        songDao.deleteAll()
    }

    private suspend fun resolvePlaylistId(playlistId: String): String {
        if (playlistId != SYNTHETIC_LIKED_ID) return playlistId
        val userId = requireUserId()
        return getOrCreateLiked(userId).id
    }

    private suspend fun getOrFindLiked(userId: String): PlaylistEntity? {
        playlistDao.getLikedFor(userId)?.let { return it }
        val remote = client.from("playlists")
            .select {
                filter {
                    eq("user_id", userId)
                    eq("kind", PLAYLIST_KIND_LIKED)
                }
            }
            .decodeList<PlaylistDto>()
            .firstOrNull() ?: return null
        val entity = remote.toEntity()
        playlistDao.upsert(entity)
        return entity
    }

    private suspend fun getOrCreateLiked(userId: String): PlaylistEntity {
        getOrFindLiked(userId)?.let { return it }
        val dto = PlaylistInsertDto(
            id = UUID.randomUUID().toString(),
            userId = userId,
            name = "Liked Songs",
            kind = PLAYLIST_KIND_LIKED,
        )
        val saved = runCatching {
            client.from("playlists")
                .insert(dto) { select() }
                .decodeSingle<PlaylistDto>()
        }.getOrElse {
            // 409 race against another client: a row already exists; refetch.
            client.from("playlists")
                .select {
                    filter {
                        eq("user_id", userId)
                        eq("kind", PLAYLIST_KIND_LIKED)
                    }
                }
                .decodeList<PlaylistDto>()
                .first()
        }
        val entity = saved.toEntity()
        playlistDao.upsert(entity)
        return entity
    }
}
