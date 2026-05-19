package com.raziber.chordsapp.di

import android.content.Context
import androidx.room.Room
import com.raziber.chordsapp.data.local.AppDatabase
import com.raziber.chordsapp.data.local.PlaylistDao
import com.raziber.chordsapp.data.local.PlaylistItemDao
import com.raziber.chordsapp.data.local.SongDao
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object DatabaseModule {

    @Provides
    @Singleton
    fun provideDatabase(@ApplicationContext context: Context): AppDatabase =
        Room.databaseBuilder(context, AppDatabase::class.java, "chords.db")
            .fallbackToDestructiveMigration()
            .build()

    @Provides
    fun provideSongDao(database: AppDatabase): SongDao = database.songDao()

    @Provides
    fun providePlaylistDao(database: AppDatabase): PlaylistDao = database.playlistDao()

    @Provides
    fun providePlaylistItemDao(database: AppDatabase): PlaylistItemDao = database.playlistItemDao()
}
