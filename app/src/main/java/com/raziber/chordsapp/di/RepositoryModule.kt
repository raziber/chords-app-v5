package com.raziber.chordsapp.di

import com.raziber.chordsapp.data.remote.UgSource
import com.raziber.chordsapp.data.remote.UgWebViewFetcher
import com.raziber.chordsapp.data.repository.DynamoPlaylistRepository
import com.raziber.chordsapp.data.repository.DynamoSongRepository
import com.raziber.chordsapp.data.repository.GoogleAuthRepository
import com.raziber.chordsapp.domain.repository.AuthRepository
import com.raziber.chordsapp.domain.repository.PlaylistRepository
import com.raziber.chordsapp.domain.repository.SongRepository
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
abstract class RepositoryModule {

    @Binds
    @Singleton
    abstract fun bindSongRepository(repository: DynamoSongRepository): SongRepository

    @Binds
    @Singleton
    abstract fun bindAuthRepository(repository: GoogleAuthRepository): AuthRepository

    @Binds
    @Singleton
    abstract fun bindPlaylistRepository(repository: DynamoPlaylistRepository): PlaylistRepository

    @Binds
    @Singleton
    abstract fun bindUgSource(source: UgWebViewFetcher): UgSource
}
