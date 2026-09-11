package com.raziber.chordsapp.data.repository

import com.raziber.chordsapp.data.auth.GoogleTokenSession
import com.raziber.chordsapp.data.local.LibraryCoverRow
import com.raziber.chordsapp.data.local.PlaylistDao
import com.raziber.chordsapp.data.local.PlaylistEntity
import com.raziber.chordsapp.data.local.PlaylistItemDao
import com.raziber.chordsapp.data.local.PlaylistItemEntity
import com.raziber.chordsapp.data.local.SongDao
import com.raziber.chordsapp.data.local.toDomain
import com.raziber.chordsapp.data.local.toEntity as playlistDtoToEntity
import com.raziber.chordsapp.data.remote.AwsApiClient
import com.raziber.chordsapp.data.remote.PlaylistDto
import com.raziber.chordsapp.data.remote.PlaylistItemDto
import com.raziber.chordsapp.data.remote.SongDto
import com.raziber.chordsapp.data.remote.toEntity as songDtoToEntity
import com.raziber.chordsapp.domain.model.PLAYLIST_KIND_LIKED
import com.raziber.chordsapp.domain.model.PLAYLIST_KIND_USER
import com.raziber.chordsapp.domain.model.Playlist
import com.raziber.chordsapp.domain.model.PlaylistRow
import com.raziber.chordsapp.domain.model.SYNTHETIC_LIKED_ID
import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.repository.PlaylistRepository
import com.raziber.chordsapp.domain.repository.SongRepository
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.serialization.Serializable
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DynamoPlaylistRepository @Inject constructor(
    private val api: AwsApiClient,
    private val tokenSession: GoogleTokenSession,
    private val playlistDao: PlaylistDao,
    private val playlistItemDao: PlaylistItemDao,
    private val songDao: SongDao,
    private val songRepository: SongRepository,
    private val hydrationQueue: SongHydrationQueue,
) : PlaylistRepository {
    private suspend fun userId(): String? = tokenSession.validToken()?.let { com.raziber.chordsapp.data.auth.GoogleIdToken.parse(it)?.user?.id }
    private suspend fun requireUserId(): String = userId() ?: throw IllegalStateException("not signed in")

    override fun observePlaylists(): Flow<List<Playlist>> = flow {
        val userId = userId() ?: return@flow emit(emptyList())
        emitAll(combine(playlistDao.observePlaylistsForUser(userId), playlistItemDao.observeLibraryCovers(userId)) { rows, covers ->
            val byPlaylist = covers.groupBy { it.playlistId }
            val real = rows.map { it.toDomain().withCovers(byPlaylist[it.id].orEmpty()) }
            val liked = real.firstOrNull { it.kind == PLAYLIST_KIND_LIKED } ?: syntheticLiked(userId)
            listOf(liked) + real.filter { it.kind != PLAYLIST_KIND_LIKED }.sortedByDescending { it.updatedAt }
        })
    }

    override fun observePlaylist(playlistId: String): Flow<Playlist?> = if (playlistId == SYNTHETIC_LIKED_ID) {
        flow { emit(syntheticLiked(userId().orEmpty())) }
    } else combine(playlistDao.observeById(playlistId), playlistItemDao.observeCoversForPlaylist(playlistId)) { row, covers -> row?.toDomain()?.withCovers(covers) }

    override fun observePlaylistItems(playlistId: String): Flow<List<Song>> =
        if (playlistId == SYNTHETIC_LIKED_ID) flowOf(emptyList()) else playlistItemDao.observeItems(playlistId).map { it.map { song -> song.toDomain() } }

    override fun observeLibraryRows(): Flow<List<PlaylistRow>> = flow {
        val user = userId() ?: return@flow emit(emptyList())
        emitAll(combine(observePlaylists(), playlistItemDao.observeLibraryCounts(user)) { playlists, counts ->
            val countById = counts.associate { it.playlistId to it.songCount }
            playlists.map { PlaylistRow(it, countById[it.id] ?: 0) }
        })
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    override fun observeLikedSourceUrls(): Flow<Set<String>> = flow {
        val user = userId() ?: return@flow emit(emptySet())
        emitAll(playlistDao.observePlaylistsForUser(user).map { rows -> rows.firstOrNull { it.kind == PLAYLIST_KIND_LIKED }?.id }
            .distinctUntilChanged().flatMapLatest { liked -> if (liked == null) flowOf(emptySet()) else songDao.observeLikedSourceUrls(liked).map { it.toSet() } })
    }

    override fun observeSongPlaylistMembership(sourceUrl: String): Flow<Set<String>> = songDao.observePlaylistIdsForSourceUrl(sourceUrl).map { it.toSet() }

    override suspend fun createPlaylist(name: String): Playlist {
        val saved = api.post<CreatePlaylistRequest, PlaylistDto>("playlists", CreatePlaylistRequest(UUID.randomUUID().toString(), name, PLAYLIST_KIND_USER), true)
        val entity = saved.playlistDtoToEntity()
        playlistDao.upsert(entity)
        return entity.toDomain()
    }

    override suspend fun renamePlaylist(id: String, name: String) {
        if (id == SYNTHETIC_LIKED_ID || playlistDao.getById(id)?.kind == PLAYLIST_KIND_LIKED) return
        val entity = api.patch<RenamePlaylistRequest, PlaylistDto>(
            "playlists/$id",
            RenamePlaylistRequest(name),
        ).playlistDtoToEntity()
        playlistDao.upsert(entity)
    }

    override suspend fun deletePlaylist(id: String) {
        if (id == SYNTHETIC_LIKED_ID || playlistDao.getById(id)?.kind == PLAYLIST_KIND_LIKED) return
        api.delete("playlists/$id")
        playlistDao.deleteById(id)
    }

    override suspend fun addSongToPlaylist(playlistId: String, sourceUrl: String, title: String, artist: String) {
        val realId = resolvePlaylistId(playlistId)
        val song = songRepository.upsertStub(sourceUrl, title, artist)
        api.putEmpty("playlists/$realId/songs/${song.id}")
        playlistItemDao.upsert(PlaylistItemEntity(realId, song.id, System.currentTimeMillis()))
        if (song.rawContent == null) hydrationQueue.enqueue(sourceUrl)
    }

    override suspend fun removeSongFromPlaylist(playlistId: String, songId: String) {
        if (playlistId == SYNTHETIC_LIKED_ID) return
        api.delete("playlists/$playlistId/songs/$songId")
        playlistItemDao.delete(playlistId, songId)
    }

    override suspend fun toggleLike(sourceUrl: String, title: String, artist: String) {
        val liked = getOrCreateLiked(requireUserId())
        val song = songDao.getBySourceUrl(sourceUrl)
        if (song != null && playlistItemDao.isInPlaylist(liked.id, song.id)) removeSongFromPlaylist(liked.id, song.id)
        else addSongToPlaylist(liked.id, sourceUrl, title, artist)
    }

    override suspend fun syncFromRemote() {
        requireUserId()
        val library = api.get<LibraryResponse>("library", authenticated = true)
        val playlists = library.playlists.map { it.playlistDtoToEntity() }
        val ids = playlists.map { it.id }.toSet()
        for (id in playlistDao.getIdsForUser(requireUserId()).toSet() - ids) {
            playlistDao.deleteById(id)
        }
        playlistDao.upsertAll(playlists)
        songDao.insertAll(library.songs.map { it.songDtoToEntity() })
        val byPlaylist = library.items.groupBy { it.playlistId }
        ids.forEach { id ->
            playlistItemDao.replaceForPlaylist(
                id,
                byPlaylist[id].orEmpty().map { it.playlistDtoToEntity() },
            )
        }
    }

    override suspend fun clearLocal() { playlistItemDao.deleteAll(); playlistDao.deleteAll(); songDao.deleteAll() }

    private suspend fun resolvePlaylistId(id: String): String = if (id == SYNTHETIC_LIKED_ID) getOrCreateLiked(requireUserId()).id else id
    private suspend fun getOrCreateLiked(userId: String): PlaylistEntity {
        playlistDao.getLikedFor(userId)?.let { return it }
        // The backend conditionally creates one liked playlist per authenticated user.
        val saved = api.post<CreatePlaylistRequest, PlaylistDto>("playlists", CreatePlaylistRequest(UUID.randomUUID().toString(), "Liked Songs", PLAYLIST_KIND_LIKED), true)
        val entity = saved.playlistDtoToEntity()
        playlistDao.upsert(entity)
        return entity
    }

    private fun syntheticLiked(userId: String) = Playlist(SYNTHETIC_LIKED_ID, userId, "Liked Songs", PLAYLIST_KIND_LIKED, Long.MAX_VALUE, Long.MAX_VALUE)
    private fun Playlist.withCovers(covers: List<LibraryCoverRow>) = if (kind == PLAYLIST_KIND_LIKED) copy(coverUrls = emptyList()) else copy(coverUrls = covers.mapNotNull { it.albumCoverUrl ?: it.artistCoverUrl }.distinct().take(4))
}

@Serializable data class CreatePlaylistRequest(val id: String, val name: String, val kind: String)
@Serializable data class RenamePlaylistRequest(val name: String)
@Serializable data class LibraryResponse(val playlists: List<PlaylistDto> = emptyList(), val songs: List<SongDto> = emptyList(), val items: List<PlaylistItemDto> = emptyList())
