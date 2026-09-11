package com.raziber.chordsapp.data.auth

import android.util.Base64
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import com.raziber.chordsapp.domain.model.User
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Stores only the short-lived Google ID token. The API validates it on every request;
 * Android never receives AWS credentials or mints its own session token.
 */
@Singleton
class GoogleTokenSession @Inject constructor(
    private val dataStore: DataStore<Preferences>,
) {
    val currentUser: Flow<User?> = dataStore.data.map { preferences ->
        GoogleIdToken.parse(preferences[TOKEN_KEY])?.takeIf { !it.isExpired() }?.user
    }

    suspend fun save(idToken: String) {
        val parsed = GoogleIdToken.parse(idToken)
            ?: throw IllegalArgumentException("Google returned an invalid ID token.")
        if (parsed.isExpired()) throw IllegalArgumentException("Google ID token has expired.")
        dataStore.edit { it[TOKEN_KEY] = idToken }
    }

    suspend fun validToken(): String? {
        var token: String? = null
        dataStore.edit { preferences ->
            val candidate = preferences[TOKEN_KEY]
            if (GoogleIdToken.parse(candidate)?.isExpired() == false) token = candidate
            else preferences.remove(TOKEN_KEY)
        }
        return token
    }

    suspend fun clear() {
        dataStore.edit { it.remove(TOKEN_KEY) }
    }

    private companion object {
        val TOKEN_KEY = stringPreferencesKey("google_id_token")
    }
}

internal data class GoogleIdToken(
    val user: User,
    val expiresAtMillis: Long,
) {
    fun isExpired(nowMillis: Long = System.currentTimeMillis()): Boolean = nowMillis >= expiresAtMillis

    companion object {
        private val json = Json { ignoreUnknownKeys = true }

        /** Parses claims locally only to restore UI state and avoid retaining expired tokens. */
        fun parse(token: String?): GoogleIdToken? = runCatching {
            val payload = token?.split('.')?.getOrNull(1) ?: return null
            val decoded = Base64.decode(payload, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
            val claims = json.parseToJsonElement(decoded.decodeToString()).jsonObject
            val subject = claims["sub"]?.jsonPrimitive?.content?.takeIf { it.isNotBlank() } ?: return null
            val expSeconds = claims["exp"]?.jsonPrimitive?.longOrNull ?: return null
            GoogleIdToken(
                user = User(
                    id = subject,
                    name = claims["name"]?.jsonPrimitive?.content.orEmpty()
                        .ifBlank { claims["email"]?.jsonPrimitive?.content.orEmpty() },
                    email = claims["email"]?.jsonPrimitive?.content.orEmpty(),
                    avatarUrl = claims["picture"]?.jsonPrimitive?.content.orEmpty(),
                ),
                expiresAtMillis = Math.multiplyExact(expSeconds, 1_000L),
            )
        }.getOrNull()
    }
}
