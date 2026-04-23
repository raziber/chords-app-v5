package com.raziber.chordsapp.ui.screen.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.raziber.chordsapp.domain.usecase.ObserveCurrentUserUseCase
import com.raziber.chordsapp.domain.usecase.SignInWithGoogleUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

data class AuthUiState(
    val isSignedIn: Boolean = false,
    val isLoading: Boolean = false,
    val errorMessage: String? = null
)

@HiltViewModel
class AuthViewModel @Inject constructor(
    observeCurrentUserUseCase: ObserveCurrentUserUseCase,
    private val signInWithGoogleUseCase: SignInWithGoogleUseCase
) : ViewModel() {

    private val transientState = kotlinx.coroutines.flow.MutableStateFlow(
        AuthUiState()
    )

    val uiState: StateFlow<AuthUiState> = kotlinx.coroutines.flow.combine(
        observeCurrentUserUseCase(),
        transientState
    ) { user, transient ->
        transient.copy(isSignedIn = user != null)
    }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5_000),
            initialValue = AuthUiState()
        )

    fun onSignInStarted() {
        transientState.value = transientState.value.copy(
            isLoading = true,
            errorMessage = null
        )
    }

    fun onSignInCancelled() {
        transientState.value = transientState.value.copy(isLoading = false)
    }

    fun onSignInFailed(message: String) {
        transientState.value = transientState.value.copy(
            isLoading = false,
            errorMessage = message
        )
    }

    fun onGoogleTokenReceived(idToken: String, rawNonce: String?) {
        viewModelScope.launch {
            runCatching {
                signInWithGoogleUseCase(idToken = idToken, rawNonce = rawNonce)
            }.onSuccess {
                transientState.value = transientState.value.copy(
                    isLoading = false,
                    errorMessage = null
                )
            }.onFailure { throwable ->
                transientState.value = transientState.value.copy(
                    isLoading = false,
                    errorMessage = throwable.message ?: "Google sign-in failed."
                )
            }
        }
    }
}
