package com.raziber.chordsapp.ui.navigation

object Routes {
    const val AUTH = "auth"
    const val HOME = "home"
    const val SONG = "song"
    const val LIBRARY = "library"
    const val TUNER = "tuner"
    const val PLAYLIST = "playlist"
    const val PLAYLIST_ID_ARG = "playlistId"
    const val SETTINGS = "settings"
    const val SONG_ID_ARG = "songId"
    const val SONG_VOTES_ARG = "votes"
    // JSON-encoded List<SongTypeOption> used by the title-card version switcher.
    // Optional — passed when the user switches from another variant of the same
    // song so the new page can keep showing the same cross-instrument options
    // (UG's per-page `versions` only lists same-instrument variants on non-chords
    // pages, so re-deriving from `versions` alone would collapse the chip).
    const val SONG_OPTIONS_ARG = "options"
}
