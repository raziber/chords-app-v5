package com.raziber.chordsapp.ui.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.navigation.NavType
import androidx.navigation.compose.currentBackStackEntryAsState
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
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val topLevelRoutes = setOf(Routes.HOME, Routes.LIBRARY)
    val showBottomBar = currentRoute in topLevelRoutes

    Scaffold(
        bottomBar = {
            if (showBottomBar) {
                NavigationBar {
                    NavigationBarItem(
                        selected = currentRoute == Routes.HOME,
                        onClick = {
                            navController.navigate(Routes.HOME) {
                                popUpTo(navController.graph.startDestinationId) { saveState = true }
                                launchSingleTop = true
                                restoreState = true
                            }
                        },
                        icon = {},
                        label = { Text(text = "Home") }
                    )
                    NavigationBarItem(
                        selected = currentRoute == Routes.LIBRARY,
                        onClick = {
                            navController.navigate(Routes.LIBRARY) {
                                popUpTo(navController.graph.startDestinationId) { saveState = true }
                                launchSingleTop = true
                                restoreState = true
                            }
                        },
                        icon = {},
                        label = { Text(text = "Library") }
                    )
                }
            }
        }
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = Routes.AUTH,
            modifier = Modifier.padding(innerPadding)
        ) {
            composable(Routes.AUTH) {
                val viewModel: AuthViewModel = hiltViewModel()
                val state = viewModel.uiState.collectAsStateWithLifecycle()
                AuthScreen(
                    state = state.value,
                    onSignInStarted = viewModel::onSignInStarted,
                    onGoogleTokenReceived = viewModel::onGoogleTokenReceived,
                    onSignInCancelled = viewModel::onSignInCancelled,
                    onSignInFailed = viewModel::onSignInFailed,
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
                    onSongClick = { songId -> navController.navigate("${Routes.SONG}/$songId") }
                )
            }

            composable(
                route = "${Routes.SONG}/{${Routes.SONG_ID_ARG}}",
                arguments = listOf(navArgument(Routes.SONG_ID_ARG) { type = NavType.StringType })
            ) { songBackStackEntry ->
                val viewModel: SongViewModel = hiltViewModel()
                val state = viewModel.uiState.collectAsStateWithLifecycle()
                SongScreen(
                    songId = songBackStackEntry.arguments?.getString(Routes.SONG_ID_ARG).orEmpty(),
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
}
