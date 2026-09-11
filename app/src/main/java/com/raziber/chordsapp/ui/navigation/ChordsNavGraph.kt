package com.raziber.chordsapp.ui.navigation

import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import android.util.Log
import androidx.compose.foundation.clickable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberTopAppBarState
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import coil.compose.AsyncImage
import com.raziber.chordsapp.R
import com.raziber.chordsapp.ui.AppViewModel
import android.net.Uri
import com.raziber.chordsapp.ui.screen.auth.AuthScreen
import com.raziber.chordsapp.ui.screen.auth.AuthViewModel
import com.raziber.chordsapp.ui.screen.home.HomeScreen
import com.raziber.chordsapp.ui.screen.home.HomeViewModel
import com.raziber.chordsapp.ui.screen.library.LibraryScreen
import com.raziber.chordsapp.ui.screen.library.LibraryViewModel
import com.raziber.chordsapp.ui.screen.playlist.PlaylistDetailScreen
import com.raziber.chordsapp.ui.screen.playlist.PlaylistDetailViewModel
import com.raziber.chordsapp.ui.screen.settings.SettingsScreen
import com.raziber.chordsapp.ui.screen.song.SongScreen
import com.raziber.chordsapp.ui.screen.song.SongTypeOption
import com.raziber.chordsapp.ui.screen.song.SongViewModel
import com.raziber.chordsapp.ui.screen.song.decodeSongTypeOptions
import com.raziber.chordsapp.ui.screen.song.encodeSongTypeOptions
import com.raziber.chordsapp.ui.screen.tuner.TunerScreen
import com.raziber.chordsapp.ui.util.KeepScreenOn

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChordsNavGraph(restorePreviousSession: Boolean = false) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val topLevelRoutes = setOf(Routes.HOME, Routes.LIBRARY, Routes.TUNER)
    val showBottomBar = currentRoute in topLevelRoutes
    val showTopBar = currentRoute != Routes.AUTH

    val appViewModel: AppViewModel = hiltViewModel()
    val authState by appViewModel.authState.collectAsStateWithLifecycle()
    val currentUser = authState.user
    val restoreDestination by appViewModel.restoreDestination.collectAsStateWithLifecycle()

    LaunchedEffect(authState, currentRoute, restoreDestination, restorePreviousSession) {
        if (!authState.isLoaded) return@LaunchedEffect
        when {
            currentUser == null && currentRoute != null && currentRoute != Routes.AUTH -> {
                navController.navigate(Routes.AUTH) {
                    popUpTo(0) { inclusive = true }
                }
            }

            currentUser != null && currentRoute == Routes.AUTH && restoreDestination.isLoaded -> {
                val target = if (restorePreviousSession) {
                    restoreDestination.route
                        ?.takeIf { it.isRestorableRoute() }
                        ?: Routes.HOME
                } else {
                    Routes.HOME
                }
                navController.navigate(Routes.HOME) {
                    popUpTo(Routes.AUTH) { inclusive = true }
                    launchSingleTop = true
                }
                if (target != Routes.HOME) {
                    runCatching {
                        navController.navigate(target)
                    }.onFailure { throwable ->
                        Log.w(TAG, "Failed to restore route $target", throwable)
                        appViewModel.rememberDestination(Routes.HOME)
                    }
                }
            }
        }
    }

    LaunchedEffect(backStackEntry, currentUser) {
        if (currentUser != null) {
            backStackEntry?.toRestorableRoute()?.let(appViewModel::rememberDestination)
        }
    }

    val isSongRoute = currentRoute?.startsWith("${Routes.SONG}/") == true
    KeepScreenOn(enabled = currentRoute == Routes.TUNER || isSongRoute)

    val topBarState = rememberTopAppBarState()
    val scrollBehavior = TopAppBarDefaults.enterAlwaysScrollBehavior(topBarState)

    LaunchedEffect(currentRoute) {
        topBarState.heightOffset = 0f
        topBarState.contentOffset = 0f
    }

    Scaffold(
        modifier = if (isSongRoute) Modifier.nestedScroll(scrollBehavior.nestedScrollConnection) else Modifier,
        topBar = {
            if (showTopBar) {
                CenterAlignedTopAppBar(
                    colors = TopAppBarDefaults.centerAlignedTopAppBarColors(
                        containerColor = MaterialTheme.colorScheme.surface,
                        scrolledContainerColor = MaterialTheme.colorScheme.surface,
                        titleContentColor = MaterialTheme.colorScheme.primary,
                        actionIconContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    ),
                    scrollBehavior = if (isSongRoute) scrollBehavior else null,
                    title = {
                        Text(
                            text = "Chords",
                            style = MaterialTheme.typography.headlineSmall,
                            modifier = Modifier.clickable(role = Role.Button) {
                                navController.navigateTopLevel(Routes.HOME)
                            }
                        )
                    },
                    actions = {
                        val avatarUrl = currentUser?.avatarUrl.orEmpty()
                        if (avatarUrl.isNotBlank()) {
                            var menuExpanded by remember { mutableStateOf(false) }
                            IconButton(onClick = { menuExpanded = true }) {
                                AsyncImage(
                                    model = avatarUrl,
                                    contentDescription = "User avatar",
                                    modifier = Modifier
                                        .size(32.dp)
                                        .clip(CircleShape)
                                )
                            }
                            DropdownMenu(
                                expanded = menuExpanded,
                                onDismissRequest = { menuExpanded = false }
                            ) {
                                DropdownMenuItem(
                                    text = { Text("Settings") },
                                    onClick = {
                                        menuExpanded = false
                                        navController.navigate(Routes.SETTINGS)
                                    }
                                )
                                DropdownMenuItem(
                                    text = { Text("Sign out") },
                                    onClick = {
                                        menuExpanded = false
                                        appViewModel.signOut()
                                    }
                                )
                            }
                        }
                    }
                )
            }
        },
        bottomBar = {
            if (showBottomBar) {
                NavigationBar(
                    containerColor = MaterialTheme.colorScheme.surface,
                    tonalElevation = 0.dp,
                ) {
                    val navColors = NavigationBarItemDefaults.colors(
                        selectedIconColor = MaterialTheme.colorScheme.onPrimaryContainer,
                        selectedTextColor = MaterialTheme.colorScheme.primary,
                        indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                        unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    NavigationBarItem(
                        selected = currentRoute == Routes.HOME,
                        onClick = {
                            navController.navigateTopLevel(Routes.HOME)
                        },
                        icon = { Icon(Icons.Filled.Home, contentDescription = null) },
                        label = { Text(text = "Home") },
                        colors = navColors,
                    )
                    NavigationBarItem(
                        selected = currentRoute == Routes.LIBRARY,
                        onClick = {
                            navController.navigateTopLevel(Routes.LIBRARY)
                        },
                        icon = { Icon(Icons.AutoMirrored.Filled.List, contentDescription = null) },
                        label = { Text(text = "Library") },
                        colors = navColors,
                    )
                    NavigationBarItem(
                        selected = currentRoute == Routes.TUNER,
                        onClick = {
                            navController.navigateTopLevel(Routes.TUNER)
                        },
                        icon = {
                            Icon(
                                painter = painterResource(R.drawable.ic_tuning_fork_24),
                                contentDescription = null,
                            )
                        },
                        label = { Text(text = "Tuner") },
                        colors = navColors,
                    )
                }
            }
        }
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = Routes.AUTH,
            modifier = Modifier.padding(innerPadding),
            enterTransition = { EnterTransition.None },
            exitTransition = { ExitTransition.None },
            popEnterTransition = { EnterTransition.None },
            popExitTransition = { ExitTransition.None }
        ) {
            composable(Routes.AUTH) {
                if (authState.isLoaded && currentUser == null) {
                    val viewModel: AuthViewModel = hiltViewModel()
                    val state = viewModel.uiState.collectAsStateWithLifecycle()
                    AuthScreen(
                        state = state.value,
                        onSignInStarted = viewModel::onSignInStarted,
                        onGoogleTokenReceived = viewModel::onGoogleTokenReceived,
                        onSignInCancelled = viewModel::onSignInCancelled,
                        onSignInFailed = viewModel::onSignInFailed,
                    )
                }
            }

            composable(Routes.HOME) {
                val viewModel: HomeViewModel = hiltViewModel()
                val state = viewModel.uiState.collectAsStateWithLifecycle()
                val liked = viewModel.likedSourceUrls.collectAsStateWithLifecycle()
                LaunchedEffect(Unit) { viewModel.resumeSearchAfterNavigation() }
                HomeScreen(
                    state = state.value,
                    likedSourceUrls = liked.value,
                    onSearchChanged = viewModel::onSearchChanged,
                    onRetry = viewModel::onRetry,
                    onSongClick = { tabUrlOrId, votes ->
                        viewModel.cancelPendingSearch()
                        val arg = if (tabUrlOrId.startsWith("http")) Uri.encode(tabUrlOrId) else tabUrlOrId
                        navController.navigate("${Routes.SONG}/$arg?${Routes.SONG_VOTES_ARG}=$votes")
                    },
                    onLoadMore = viewModel::loadNextPage,
                    onToggleLike = viewModel::toggleLike,
                )
            }

            composable(
                route = "${Routes.SONG}/{${Routes.SONG_ID_ARG}}?${Routes.SONG_VOTES_ARG}={${Routes.SONG_VOTES_ARG}}&${Routes.SONG_OPTIONS_ARG}={${Routes.SONG_OPTIONS_ARG}}",
                arguments = listOf(
                    navArgument(Routes.SONG_ID_ARG) { type = NavType.StringType },
                    navArgument(Routes.SONG_VOTES_ARG) { type = NavType.IntType; defaultValue = 0 },
                    navArgument(Routes.SONG_OPTIONS_ARG) {
                        type = NavType.StringType
                        nullable = true
                        defaultValue = null
                    }
                )
            ) { songBackStackEntry ->
                val viewModel: SongViewModel = hiltViewModel()
                val state = viewModel.uiState.collectAsStateWithLifecycle()
                val liked = viewModel.likedSourceUrls.collectAsStateWithLifecycle()
                val votes = songBackStackEntry.arguments?.getInt(Routes.SONG_VOTES_ARG) ?: 0
                val optionsJson = songBackStackEntry.arguments?.getString(Routes.SONG_OPTIONS_ARG)
                val optionsOverride = remember(optionsJson) { decodeSongTypeOptions(optionsJson) }
                SongScreen(
                    songId = songBackStackEntry.arguments?.getString(Routes.SONG_ID_ARG).orEmpty(),
                    state = state.value,
                    onLoadSong = { arg -> viewModel.loadSong(arg, votes) },
                    likedSourceUrls = liked.value,
                    onToggleLike = viewModel::toggleLike,
                    optionsOverride = optionsOverride,
                    onShowChordShapes = viewModel::showChordShapes,
                    onDismissChordShapes = viewModel::dismissChordShapes,
                    onVariantClick = { picked, allOptions ->
                        // Replace, don't push: switching types is "view this song a
                        // different way," not "keep both open." popUpTo on the current
                        // entry id keeps the back stack from growing with every switch.
                        // Carry the full options list along so the next page can keep
                        // showing the same cross-instrument switcher — UG's per-page
                        // versions only lists same-instrument variants on non-chords
                        // pages and would otherwise collapse the chip after one hop.
                        val encodedOptions = Uri.encode(encodeSongTypeOptions(allOptions))
                        navController.navigate(
                            "${Routes.SONG}/${Uri.encode(picked.tabUrl)}" +
                                "?${Routes.SONG_VOTES_ARG}=${picked.votes}" +
                                "&${Routes.SONG_OPTIONS_ARG}=$encodedOptions"
                        ) {
                            popUpTo(songBackStackEntry.destination.id) { inclusive = true }
                        }
                    },
                )
            }

            composable(Routes.LIBRARY) {
                val viewModel: LibraryViewModel = hiltViewModel()
                val state = viewModel.uiState.collectAsStateWithLifecycle()
                LibraryScreen(
                    state = state.value,
                    onPlaylistClick = { id ->
                        navController.navigate("${Routes.PLAYLIST}/${Uri.encode(id)}")
                    },
                    onCreatePlaylist = viewModel::createPlaylist,
                    onRenamePlaylist = viewModel::renamePlaylist,
                    onDeletePlaylist = viewModel::deletePlaylist,
                    onRefresh = viewModel::refresh,
                )
            }

            composable(Routes.TUNER) {
                TunerScreen()
            }

            composable(
                route = "${Routes.PLAYLIST}/{${Routes.PLAYLIST_ID_ARG}}",
                arguments = listOf(navArgument(Routes.PLAYLIST_ID_ARG) { type = NavType.StringType })
            ) {
                val viewModel: PlaylistDetailViewModel = hiltViewModel()
                val state = viewModel.uiState.collectAsStateWithLifecycle()
                val liked = viewModel.likedSourceUrls.collectAsStateWithLifecycle()
                PlaylistDetailScreen(
                    state = state.value,
                    likedSourceUrls = liked.value,
                    onBack = { navController.popBackStack() },
                    onSongClick = { song ->
                        val arg = if (song.rawContent != null) song.id
                                  else Uri.encode(song.sourceUrl)
                        val votesPart = if (song.rawContent == null && song.votes != null)
                            "?${Routes.SONG_VOTES_ARG}=${song.votes}" else ""
                        navController.navigate("${Routes.SONG}/$arg$votesPart")
                    },
                    onToggleLike = viewModel::toggleLike,
                    onRenamePlaylist = viewModel::renamePlaylist,
                    onDeletePlaylist = viewModel::deletePlaylist,
                    onConfirmRemove = { viewModel.confirmRemove(it) },
                    onUndoRemove = { viewModel.undoRemove(it) },
                )
            }

            composable(Routes.SETTINGS) {
                SettingsScreen()
            }
        }
    }
}

private fun NavHostController.navigateTopLevel(route: String) {
    navigate(route) {
        popUpTo(Routes.HOME) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

private fun NavBackStackEntry.toRestorableRoute(): String? {
    val route = destination.route
    return when {
        route == Routes.HOME ||
            route == Routes.LIBRARY ||
            route == Routes.TUNER ||
            route == Routes.SETTINGS -> route

        route?.startsWith("${Routes.SONG}/{") == true -> {
            val songId = arguments?.getString(Routes.SONG_ID_ARG)
                ?.takeIf { it.isNotBlank() }
                ?: return null
            val votes = arguments?.getInt(Routes.SONG_VOTES_ARG) ?: 0
            val options = arguments?.getString(Routes.SONG_OPTIONS_ARG)
                ?.takeIf { it.isNotBlank() }
            buildString {
                append(Routes.SONG)
                append("/")
                append(Uri.encode(songId))
                append("?")
                append(Routes.SONG_VOTES_ARG)
                append("=")
                append(votes)
                if (options != null) {
                    append("&")
                    append(Routes.SONG_OPTIONS_ARG)
                    append("=")
                    append(Uri.encode(options))
                }
            }
        }

        route?.startsWith("${Routes.PLAYLIST}/{") == true -> {
            val playlistId = arguments?.getString(Routes.PLAYLIST_ID_ARG)
                ?.takeIf { it.isNotBlank() }
                ?: return null
            "${Routes.PLAYLIST}/${Uri.encode(playlistId)}"
        }

        else -> null
    }
}

private fun String.isRestorableRoute(): Boolean =
    this == Routes.HOME ||
        this == Routes.LIBRARY ||
        this == Routes.TUNER ||
        this == Routes.SETTINGS ||
        startsWith("${Routes.SONG}/") ||
        startsWith("${Routes.PLAYLIST}/")

private const val TAG = "ChordsNavGraph"
