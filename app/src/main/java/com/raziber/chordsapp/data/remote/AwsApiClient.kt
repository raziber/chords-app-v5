package com.raziber.chordsapp.data.remote

import com.raziber.chordsapp.BuildConfig
import com.raziber.chordsapp.data.auth.GoogleTokenSession
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.engine.android.Android
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.isSuccess
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** Small authenticated client for the API Gateway contract. */
@Singleton
class AwsApiClient @Inject constructor(
    private val tokenSession: GoogleTokenSession,
) {
    @PublishedApi
    internal val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    @PublishedApi
    internal val client = HttpClient(Android) {
        install(ContentNegotiation) { json(json) }
    }

    suspend inline fun <reified Response> get(path: String, authenticated: Boolean = false): Response =
        execute(client.get(url(path)) { authorize(authenticated) }).body()

    suspend inline fun <reified Request, reified Response> post(
        path: String,
        payload: Request,
        authenticated: Boolean = false,
    ): Response = execute(client.post(url(path)) { authorize(authenticated); setBody(payload) }).body()

    suspend inline fun <reified Request, reified Response> put(
        path: String,
        payload: Request,
        authenticated: Boolean = true,
    ): Response = execute(client.put(url(path)) { authorize(authenticated); setBody(payload) }).body()

    suspend fun putEmpty(path: String, authenticated: Boolean = true) {
        execute(client.put(url(path)) { authorize(authenticated) })
    }

    suspend inline fun <reified Request, reified Response> patch(
        path: String,
        payload: Request,
        authenticated: Boolean = true,
    ): Response = execute(client.patch(url(path)) { authorize(authenticated); setBody(payload) }).body()

    suspend fun delete(path: String, authenticated: Boolean = true) {
        execute(client.delete(url(path)) { authorize(authenticated) })
    }

    @PublishedApi
    internal suspend fun io.ktor.client.request.HttpRequestBuilder.authorize(required: Boolean) {
        header(HttpHeaders.Accept, ContentType.Application.Json)
        header(HttpHeaders.ContentType, ContentType.Application.Json)
        val token = tokenSession.validToken()
        if (required && token == null) throw IllegalStateException("not signed in")
        token?.let { bearerAuth(it) }
    }

    @PublishedApi
    internal suspend fun execute(response: HttpResponse): HttpResponse {
        if (!response.status.isSuccess()) {
            throw AwsApiException(response.status.value, response.bodyAsText())
        }
        return response
    }

    @PublishedApi
    internal fun url(path: String): String {
        val base = BuildConfig.AWS_API_BASE_URL.trim().trimEnd('/')
        check(base.isNotBlank()) { "AWS_API_BASE_URL is not configured." }
        return "$base/${path.trimStart('/')}"
    }
}

class AwsApiException(val statusCode: Int, responseBody: String) :
    IllegalStateException("AWS API request failed ($statusCode): ${responseBody.take(512)}")
