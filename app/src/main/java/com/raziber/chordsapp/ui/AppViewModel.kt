package com.raziber.chordsapp.ui

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.data.local.SessionPreferences
import com.raziber.chordsapp.domain.model.User
import com.raziber.chordsapp.domain.repository.AuthRepository
import com.raziber.chordsapp.domain.repository.PlaylistRepository
import com.raziber.chordsapp.domain.usecase.ObserveCurrentUserUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

data class RestoreDestinationState(
    val isLoaded: Boolean = false,
    val route: String? = null
)

@HiltViewModel
class AppViewModel @Inject constructor(
    observeCurrentUser: ObserveCurrentUserUseCase,
    private val authRepository: AuthRepository,
    private val playlistRepository: PlaylistRepository,
    private val sessionPreferences: SessionPreferences,
) : ViewModel() {

    val currentUser: StateFlow<User?> = observeCurrentUser()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    val restoreDestination: StateFlow<RestoreDestinationState> = sessionPreferences.recentRoute
        .map { recent ->
            val route = recent
                ?.takeIf { System.currentTimeMillis() - it.savedAtMillis <= RESTORE_WINDOW_MILLIS }
                ?.route
            RestoreDestinationState(isLoaded = true, route = route)
        }
        .stateIn(viewModelScope, SharingStarted.Eagerly, RestoreDestinationState())

    init {
        viewModelScope.launch {
            var prevUserId: String? = null
            currentUser.collect { user ->
                val newId = user?.id
                val signedOut = prevUserId != null && newId == null
                val signedIn = newId != null && prevUserId != newId
                val accountSwitch = prevUserId != null && newId != null && prevUserId != newId
                if (signedOut || accountSwitch) {
                    runCatching { sessionPreferences.clearTransientContext() }
                        .onFailure { Log.w(TAG, "clearTransientContext failed: ${it.message}") }
                    runCatching { playlistRepository.clearLocal() }
                        .onFailure { Log.w(TAG, "clearLocal failed: ${it.message}") }
                }
                if (signedIn) {
                    launch {
                        runCatching { playlistRepository.syncFromRemote() }
                            .onFailure { Log.w(TAG, "syncFromRemote failed: ${it.message}") }
                    }
                }
                prevUserId = newId
            }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            runCatching { sessionPreferences.clearTransientContext() }
                .onFailure { Log.w(TAG, "clearTransientContext failed: ${it.message}") }
            authRepository.signOut()
        }
    }

    fun rememberDestination(route: String) {
        viewModelScope.launch {
            runCatching { sessionPreferences.rememberRoute(route) }
                .onFailure { Log.w(TAG, "rememberRoute failed: ${it.message}") }
        }
    }

    private companion object {
        const val TAG = "AppViewModel"
        const val RESTORE_WINDOW_MILLIS = 4 * 60 * 60 * 1000L
    }
}
