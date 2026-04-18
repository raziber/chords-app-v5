package com.raziber.chordsapp.domain.usecase

import com.raziber.chordsapp.domain.model.Song
import com.raziber.chordsapp.domain.repository.SongRepository
import javax.inject.Inject

class GetSongUseCase @Inject constructor(
    private val songRepository: SongRepository
) {
    suspend operator fun invoke(songId: String): Song? = songRepository.getSong(songId)
}
