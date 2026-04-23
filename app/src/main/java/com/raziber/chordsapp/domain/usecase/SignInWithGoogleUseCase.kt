package com.raziber.chordsapp.domain.usecase

import com.raziber.chordsapp.domain.repository.AuthRepository
import javax.inject.Inject

class SignInWithGoogleUseCase @Inject constructor(
    private val authRepository: AuthRepository
) {
    suspend operator fun invoke(idToken: String, rawNonce: String? = null) =
        authRepository.signInWithGoogle(idToken = idToken, rawNonce = rawNonce)
}
