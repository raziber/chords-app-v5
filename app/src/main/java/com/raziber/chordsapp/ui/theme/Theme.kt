package com.raziber.chordsapp.ui.theme

import android.app.Activity
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

private val CampfireColors = darkColorScheme(
    primary             = Ember,
    onPrimary           = DeepBrown,
    primaryContainer    = EmberDeep,
    onPrimaryContainer  = EmberLight,

    secondary           = Caramel,
    onSecondary         = DeepBrown,
    secondaryContainer  = CaramelDeep,
    onSecondaryContainer = CaramelLight,

    tertiary            = Gold,
    onTertiary          = DeepBrown,
    tertiaryContainer   = GoldDeep,
    onTertiaryContainer = GoldLight,

    background          = NightDeep,
    onBackground        = Cream,

    surface             = NightSurface,
    onSurface           = Cream,
    surfaceVariant      = NightVariant,
    onSurfaceVariant    = CreamDim,
    surfaceTint         = Ember,

    inverseSurface      = Cream,
    inverseOnSurface    = NightDeep,
    inversePrimary      = EmberDeep,

    outline             = Smoke,
    outlineVariant      = SmokeDim,

    error               = WarmError,
    onError             = DeepBrown,
    errorContainer      = WarmErrorDeep,
    onErrorContainer    = WarmErrorLight,

    scrim               = NightDeep,
)

@Composable
fun ChordsTheme(content: @Composable () -> Unit) {
    val colors = CampfireColors
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as Activity).window
            window.statusBarColor = colors.background.toArgb()
            window.navigationBarColor = colors.background.toArgb()
            val insets = WindowCompat.getInsetsController(window, view)
            insets.isAppearanceLightStatusBars = false
            insets.isAppearanceLightNavigationBars = false
        }
    }
    MaterialTheme(
        colorScheme = colors,
        typography = ChordsTypography,
        content = content
    )
}
