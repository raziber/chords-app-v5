package com.raziber.chordsapp.data.repository

import com.raziber.chordsapp.data.auth.SupabaseClientProvider
import com.raziber.chordsapp.domain.model.User
import com.raziber.chordsapp.domain.repository.AuthRepository
import io.github.jan.supabase.gotrue.auth
import io.github.jan.supabase.gotrue.SessionStatus
import io.github.jan.supabase.gotrue.providers.Google
import io.github.jan.supabase.gotrue.providers.builtin.IDToken
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.transform
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class SupabaseAuthRepository @Inject constructor(
    supabaseClientProvider: SupabaseClientProvider
) : AuthRepository {

    private val supabase = supabaseClientProvider.client

    override val currentUser: Flow<User?> = supabase.auth.sessionStatus
        .transform { status ->
            when (status) {
                is SessionStatus.Authenticated -> emit(status.session.user?.toDomainUser())
                SessionStatus.LoadingFromStorage -> {
                    supabase.auth.currentUserOrNull()?.toDomainUser()?.let { emit(it) }
                }
                SessionStatus.NetworkError -> emit(supabase.auth.currentUserOrNull()?.toDomainUser())
                is SessionStatus.NotAuthenticated -> emit(null)
            }
        }
        .distinctUntilChanged()

    override suspend fun signInWithGoogle(idToken: String, rawNonce: String?) {
        supabase.auth.signInWith(IDToken) {
            this.idToken = idToken
            provider = Google
            nonce = rawNonce.orEmpty()
        }
    }

    override suspend fun signOut() {
        supabase.auth.signOut()
    }
}

private fun io.github.jan.supabase.gotrue.user.UserInfo.toDomainUser(): User {
    val metadataName = userMetadata?.get("name")?.toString()?.trim('"')
    val fullName = metadataName?.takeIf { it.isNotBlank() } ?: email.orEmpty()
    val avatarUrl = userMetadata?.get("avatar_url")?.toString()?.trim('"').orEmpty()
    return User(
        id = id,
        name = fullName,
        email = email.orEmpty(),
        avatarUrl = avatarUrl
    )
}
