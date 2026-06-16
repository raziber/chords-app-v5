package com.raziber.chordsapp.ui.util

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.view.WindowManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalContext

@Composable
fun KeepScreenOn(enabled: Boolean) {
    val window = LocalContext.current.findActivity()?.window

    DisposableEffect(window, enabled) {
        val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        val hadFlag = window?.attributes?.flags?.and(flag) == flag

        if (enabled) {
            window?.addFlags(flag)
        }

        onDispose {
            if (enabled && !hadFlag) {
                window?.clearFlags(flag)
            }
        }
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
