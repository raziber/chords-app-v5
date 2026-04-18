package com.raziber.chordsapp.domain.usecase

import com.raziber.chordsapp.domain.model.User
import com.raziber.chordsapp.domain.repository.AuthRepository
import kotlinx.coroutines.flow.Flow
import javax.inject.Inject

class ObserveCurrentUserUseCase @Inject constructor(
    private val authRepository: AuthRepository
) {
    operator fun invoke(): Flow<User?> = authRepository.currentUser
}
