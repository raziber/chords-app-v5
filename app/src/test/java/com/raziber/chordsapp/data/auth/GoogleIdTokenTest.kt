package com.raziber.chordsapp.data.auth

import com.raziber.chordsapp.domain.model.User
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GoogleIdTokenTest {
    @Test fun `malformed token is rejected`() {
        assertNull(GoogleIdToken.parse("not-a-jwt"))
        assertNull(GoogleIdToken.parse("header.not-base64.signature"))
    }

    @Test fun `expiry uses the JWT exp instant`() {
        val token = GoogleIdToken(User("user", "User", "user@example.test"), expiresAtMillis = 2_000)
        assertFalse(token.isExpired(nowMillis = 1_999))
        assertTrue(token.isExpired(nowMillis = 2_000))
    }
}
