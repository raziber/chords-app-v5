package com.raziber.chordsapp.ui.navigation

import androidx.compose.runtime.Composable
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.raziber.chordsapp.ui.screen.auth.AuthScreen
import com.raziber.chordsapp.ui.screen.auth.AuthViewModel
import com.raziber.chordsapp.ui.screen.home.HomeScreen
import com.raziber.chordsapp.ui.screen.home.HomeViewModel
import com.raziber.chordsapp.ui.screen.library.LibraryScreen
import com.raziber.chordsapp.ui.screen.library.LibraryViewModel
import com.raziber.chordsapp.ui.screen.song.SongScreen
import com.raziber.chordsapp.ui.screen.song.SongViewModel

@Composable
fun ChordsNavGraph() {
    val navController = rememberNavController()

    NavHost(navController = navController, startDestination = Routes.AUTH) {
        composable(Routes.AUTH) {
            val viewModel: AuthViewModel = hiltViewModel()
            val state = viewModel.uiState.collectAsStateWithLifecycle()
            AuthScreen(
                state = state.value,
                onSignInClicked = viewModel::onSignInClicked,
                onSignedIn = {
                    navController.navigate(Routes.HOME) {
                        popUpTo(Routes.AUTH) { inclusive = true }
                    }
                }
            )
        }

        composable(Routes.HOME) {
            val viewModel: HomeViewModel = hiltViewModel()
            val state = viewModel.uiState.collectAsStateWithLifecycle()
            HomeScreen(
                state = state.value,
                onSearchChanged = viewModel::onSearchChanged,
                onSongClick = { songId -> navController.navigate("${Routes.SONG}/$songId") },
                onLibraryClick = { navController.navigate(Routes.LIBRARY) }
            )
        }

        composable(
            route = "${Routes.SONG}/{${Routes.SONG_ID_ARG}}",
            arguments = listOf(navArgument(Routes.SONG_ID_ARG) { type = NavType.StringType })
        ) { backStackEntry ->
            val viewModel: SongViewModel = hiltViewModel()
            val state = viewModel.uiState.collectAsStateWithLifecycle()
            SongScreen(
                songId = backStackEntry.arguments?.getString(Routes.SONG_ID_ARG).orEmpty(),
                state = state.value,
                onLoadSong = viewModel::loadSong
            )
        }

        composable(Routes.LIBRARY) {
            val viewModel: LibraryViewModel = hiltViewModel()
            val state = viewModel.uiState.collectAsStateWithLifecycle()
            LibraryScreen(state = state.value)
        }
    }
}
