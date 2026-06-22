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
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

data class RestoreDestinationState(
    val isLoaded: Boolean = false,
    val route: String? = null
)

data class AppAuthState(
    val isLoaded: Boolean = false,
    val user: User? = null,
)

@HiltViewModel
class AppViewModel @Inject constructor(
    observeCurrentUser: ObserveCurrentUserUseCase,
    private val authRepository: AuthRepository,
    private val playlistRepository: PlaylistRepository,
    private val sessionPreferences: SessionPreferences,
) : ViewModel() {

    val authState: StateFlow<AppAuthState> = observeCurrentUser()
        .map { user -> AppAuthState(isLoaded = true, user = user) }
        .stateIn(viewModelScope, SharingStarted.Eagerly, AppAuthState())

    val restoreDestination: StateFlow<RestoreDestinationState> = sessionPreferences.recentRoute
        .map { recent ->
            RestoreDestinationState(isLoaded = true, route = recent?.route)
        }
        .stateIn(viewModelScope, SharingStarted.Eagerly, RestoreDestinationState())

    init {
        viewModelScope.launch {
            var lastUserId: String? = null
            authState.collect { state ->
                if (!state.isLoaded) return@collect
                val user = state.user
                val newId = user?.id
                val signedIn = newId != null && lastUserId != newId
                val accountSwitch = lastUserId != null && newId != null && lastUserId != newId
                if (accountSwitch) {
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
                if (newId != null) lastUserId = newId
            }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            runCatching { sessionPreferences.clearTransientContext() }
                .onFailure { Log.w(TAG, "clearTransientContext failed: ${it.message}") }
            runCatching { playlistRepository.clearLocal() }
                .onFailure { Log.w(TAG, "clearLocal failed: ${it.message}") }
            authRepository.signOut()
        }
    }

    fun rememberDestination(route: String) {
        viewModelScope.launch {
            runCatching { sessionPreferences.rememberRoute(route) }
                .onFailure { Log.w(TAG, "rememberRoute failed: ${it.message}") }
        }
    }

    private companion object { const val TAG = "AppViewModel" }
}
