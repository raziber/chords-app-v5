package com.raziber.chordsapp.domain.usecase

import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.repository.SongRepository
import kotlinx.coroutines.flow.Flow
import javax.inject.Inject

class ObserveSongsUseCase @Inject constructor(
    private val songRepository: SongRepository
) {
    operator fun invoke(): Flow<List<Song>> = songRepository.observeSongs()
}
