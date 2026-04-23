package com.raziber.chordsapp.ui.screen.auth

import android.app.Activity
import android.util.Base64
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import com.raziber.chordsapp.BuildConfig
import java.security.MessageDigest
import java.security.SecureRandom

sealed interface GoogleSignInResult {
    data class Success(
        val idToken: String,
        val rawNonce: String
    ) : GoogleSignInResult

    data object Cancelled : GoogleSignInResult

    data class Failure(val message: String) : GoogleSignInResult
}

object GoogleCredentialSignIn {

    suspend fun signIn(activity: Activity): GoogleSignInResult {
        if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isBlank()) {
            return GoogleSignInResult.Failure(
                "GOOGLE_WEB_CLIENT_ID is missing. Add it to local.properties."
            )
        }

        val nonce = generateNonce()
        val hashedNonce = sha256(nonce)
        val credentialManager = CredentialManager.create(activity)
        val googleOption = GetSignInWithGoogleOption.Builder(
            serverClientId = BuildConfig.GOOGLE_WEB_CLIENT_ID
        ).setNonce(hashedNonce).build()

        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleOption)
            .build()

        return try {
            val result = credentialManager.getCredential(
                request = request,
                context = activity
            )
            val credential = result.credential
            if (credential is CustomCredential &&
                credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
            ) {
                val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
                GoogleSignInResult.Success(
                    idToken = googleCredential.idToken,
                    rawNonce = nonce
                )
            } else {
                GoogleSignInResult.Failure("Unexpected Google credential response.")
            }
        } catch (_: androidx.credentials.exceptions.GetCredentialCancellationException) {
            GoogleSignInResult.Cancelled
        } catch (_: androidx.credentials.exceptions.NoCredentialException) {
            GoogleSignInResult.Failure("No Google account is available on this device.")
        } catch (exception: GetCredentialException) {
            GoogleSignInResult.Failure(
                exception.message ?: "Google sign-in could not be started."
            )
        } catch (_: GoogleIdTokenParsingException) {
            GoogleSignInResult.Failure("Google returned an invalid ID token.")
        }
    }

    suspend fun clearState(activity: Activity) {
        CredentialManager.create(activity).clearCredentialState(ClearCredentialStateRequest())
    }

    private fun generateNonce(byteLength: Int = 32): String {
        val randomBytes = ByteArray(byteLength)
        SecureRandom().nextBytes(randomBytes)
        return Base64.encodeToString(
            randomBytes,
            Base64.NO_WRAP or Base64.URL_SAFE or Base64.NO_PADDING
        )
    }

    private fun sha256(input: String): String {
        val bytes = MessageDigest.getInstance("SHA-256").digest(input.toByteArray())
        return bytes.joinToString("") { "%02x".format(it) }
    }
}
