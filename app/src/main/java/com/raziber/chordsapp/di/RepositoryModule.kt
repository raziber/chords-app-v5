package com.raziber.chordsapp.di

import com.raziber.chordsapp.data.repository.SupabaseAuthRepository
import com.raziber.chordsapp.data.repository.SupabasePlaylistRepository
import com.raziber.chordsapp.data.repository.SupabaseSongRepository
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
    abstract fun bindSongRepository(repository: SupabaseSongRepository): SongRepository

    @Binds
    @Singleton
    abstract fun bindAuthRepository(repository: SupabaseAuthRepository): AuthRepository

    @Binds
    @Singleton
    abstract fun bindPlaylistRepository(repository: SupabasePlaylistRepository): PlaylistRepository
}
