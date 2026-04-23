package com.raziber.chordsapp.domain.repository

import com.raziber.chordsapp.domain.model.User
import kotlinx.coroutines.flow.Flow

interface AuthRepository {
    val currentUser: Flow<User?>
    suspend fun signInWithGoogle(idToken: String, rawNonce: String? = null)
    suspend fun signOut()
}
