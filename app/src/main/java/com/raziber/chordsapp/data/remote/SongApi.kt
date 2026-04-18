package com.raziber.chordsapp.data.remote

import retrofit2.http.GET

interface SongApi {
    @GET("songs")
    suspend fun getSongs(): List<SongDto>
}
