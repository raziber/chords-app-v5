package com.raziber.chordsapp.ui.screen.auth

import android.app.Activity
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.raziber.chordsapp.R
import kotlinx.coroutines.launch

@Composable
fun AuthScreen(
    state: AuthUiState,
    onSignInStarted: () -> Unit,
    onGoogleTokenReceived: (String, String?) -> Unit,
    onSignInCancelled: () -> Unit,
    onSignInFailed: (String) -> Unit,
    onSignedIn: () -> Unit
) {
    val context = LocalContext.current
    val activity = context as? Activity
    val scope = rememberCoroutineScope()

    LaunchedEffect(state.isSignedIn) {
        if (state.isSignedIn) onSignedIn()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = "Chords",
            style = MaterialTheme.typography.displayMedium,
            color = MaterialTheme.colorScheme.primary,
            textAlign = TextAlign.Center
        )

        Spacer(modifier = Modifier.height(8.dp))

        Text(
            text = "Songs around the campfire.",
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center
        )

        Spacer(modifier = Modifier.height(40.dp))

        SignInWithGoogleButton(
            onClick = {
                if (activity == null) {
                    onSignInFailed("Google sign-in requires an activity context.")
                    return@SignInWithGoogleButton
                }

                scope.launch {
                    onSignInStarted()
                    when (val result = GoogleCredentialSignIn.signIn(activity)) {
                        is GoogleSignInResult.Success -> {
                            onGoogleTokenReceived(result.idToken, result.rawNonce)
                        }
                        GoogleSignInResult.Cancelled -> onSignInCancelled()
                        is GoogleSignInResult.Failure -> onSignInFailed(result.message)
                    }
                }
            },
            enabled = !state.isLoading
        )

        if (state.errorMessage != null) {
            Spacer(modifier = Modifier.height(16.dp))
            Text(
                text = state.errorMessage,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.error,
                textAlign = TextAlign.Center
            )
        }
    }
}

@Composable
private fun SignInWithGoogleButton(
    onClick: () -> Unit,
    enabled: Boolean,
    modifier: Modifier = Modifier
) {
    Box(
        modifier = modifier
            .size(width = 175.dp, height = 48.dp)
            .alpha(if (enabled) 1f else 0.38f)
            .clickable(
                enabled = enabled,
                role = Role.Button,
                onClick = onClick
            ),
        contentAlignment = Alignment.Center
    ) {
        Image(
            painter = painterResource(id = R.drawable.google_signin_light_rd_si),
            contentDescription = "Sign in with Google",
            modifier = Modifier.size(width = 175.dp, height = 40.dp)
        )
    }
}
