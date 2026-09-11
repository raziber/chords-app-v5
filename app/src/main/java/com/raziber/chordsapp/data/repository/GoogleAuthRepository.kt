package com.raziber.chordsapp.data.repository

import com.raziber.chordsapp.data.auth.GoogleTokenSession
import com.raziber.chordsapp.domain.model.User
import com.raziber.chordsapp.domain.repository.AuthRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import javax.inject.Inject
import javax.inject.Singleton

/** Google issues the identity token; API Gateway verifies it for AWS-backed operations. */
@Singleton
class GoogleAuthRepository @Inject constructor(
    private val tokenSession: GoogleTokenSession,
) : AuthRepository {
    override val currentUser: Flow<User?> = tokenSession.currentUser.distinctUntilChanged()

    override suspend fun signInWithGoogle(idToken: String, rawNonce: String?) {
        // Credential Manager already obtained this token. The nonce belongs to the Google
        // request; validation happens at API Gateway, not in the Android client.
        tokenSession.save(idToken)
    }

    override suspend fun signOut() = tokenSession.clear()
}
