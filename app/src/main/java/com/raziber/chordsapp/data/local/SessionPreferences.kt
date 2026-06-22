package com.raziber.chordsapp.data.local

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import javax.inject.Inject

data class RecentRoute(
    val route: String,
    val savedAtMillis: Long
)

class SessionPreferences @Inject constructor(
    private val dataStore: DataStore<Preferences>
) {
    val isSignedIn: Flow<Boolean> = dataStore.data.map { preferences ->
        preferences[IS_SIGNED_IN_KEY] ?: false
    }

    val recentRoute: Flow<RecentRoute?> = dataStore.data.map { preferences ->
        val route = preferences[RECENT_ROUTE_KEY]?.takeIf { it.isNotBlank() } ?: return@map null
        val savedAt = preferences[RECENT_ROUTE_SAVED_AT_KEY] ?: 0L
        RecentRoute(route = route, savedAtMillis = savedAt)
    }

    suspend fun setSignedIn(value: Boolean) {
        dataStore.edit { preferences ->
            preferences[IS_SIGNED_IN_KEY] = value
        }
    }

    suspend fun rememberRoute(route: String, savedAtMillis: Long = System.currentTimeMillis()) {
        dataStore.edit { preferences ->
            preferences[RECENT_ROUTE_KEY] = route
            preferences[RECENT_ROUTE_SAVED_AT_KEY] = savedAtMillis
        }
    }

    suspend fun clearTransientContext() {
        dataStore.edit { preferences ->
            preferences.remove(RECENT_ROUTE_KEY)
            preferences.remove(RECENT_ROUTE_SAVED_AT_KEY)
        }
    }

    private companion object {
        val IS_SIGNED_IN_KEY = booleanPreferencesKey("is_signed_in")
        val RECENT_ROUTE_KEY = stringPreferencesKey("recent_route")
        val RECENT_ROUTE_SAVED_AT_KEY = longPreferencesKey("recent_route_saved_at")
    }
}
