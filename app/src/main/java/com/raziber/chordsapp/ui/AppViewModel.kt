package com.raziber.chordsapp.ui

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.domain.model.User
import com.raziber.chordsapp.domain.repository.AuthRepository
import com.raziber.chordsapp.domain.repository.PlaylistRepository
import com.raziber.chordsapp.domain.usecase.ObserveCurrentUserUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class AppViewModel @Inject constructor(
    observeCurrentUser: ObserveCurrentUserUseCase,
    private val authRepository: AuthRepository,
    private val playlistRepository: PlaylistRepository,
) : ViewModel() {

    val currentUser: StateFlow<User?> = observeCurrentUser()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    init {
        viewModelScope.launch {
            var prevUserId: String? = null
            currentUser.collect { user ->
                val newId = user?.id
                val signedOut = prevUserId != null && newId == null
                val signedIn = newId != null && prevUserId != newId
                val accountSwitch = prevUserId != null && newId != null && prevUserId != newId
                if (signedOut || accountSwitch) {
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
        viewModelScope.launch { authRepository.signOut() }
    }

    private companion object { const val TAG = "AppViewModel" }
}
