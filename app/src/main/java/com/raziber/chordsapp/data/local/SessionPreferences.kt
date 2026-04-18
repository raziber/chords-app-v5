package com.raziber.chordsapp.data.local

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import javax.inject.Inject

class SessionPreferences @Inject constructor(
    private val dataStore: DataStore<Preferences>
) {
    val isSignedIn: Flow<Boolean> = dataStore.data.map { preferences ->
        preferences[IS_SIGNED_IN_KEY] ?: false
    }

    suspend fun setSignedIn(value: Boolean) {
        dataStore.edit { preferences ->
            preferences[IS_SIGNED_IN_KEY] = value
        }
    }

    private companion object {
        val IS_SIGNED_IN_KEY = booleanPreferencesKey("is_signed_in")
    }
}
