package com.raziber.chordsapp.data.repository

import com.raziber.chordsapp.data.local.SessionPreferences
import com.raziber.chordsapp.domain.model.User
import com.raziber.chordsapp.domain.repository.AuthRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class FakeAuthRepository @Inject constructor(
    private val sessionPreferences: SessionPreferences
) : AuthRepository {

    override val currentUser: Flow<User?> = sessionPreferences.isSignedIn.map { signedIn ->
        if (!signedIn) null else User(id = "demo-user", name = "Demo User", email = "demo@example.com")
    }

    override suspend fun signInWithGoogle() {
        sessionPreferences.setSignedIn(true)
    }

    override suspend fun signOut() {
        sessionPreferences.setSignedIn(false)
    }
}
