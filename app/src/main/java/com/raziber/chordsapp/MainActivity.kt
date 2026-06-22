package com.raziber.chordsapp

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview
import com.raziber.chordsapp.ui.navigation.ChordsNavGraph
import com.raziber.chordsapp.ui.theme.ChordsTheme
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            ChordsApp(restorePreviousSession = savedInstanceState != null)
        }
    }
}

@Composable
fun ChordsApp(restorePreviousSession: Boolean = false) {
    ChordsTheme {
        Surface {
            ChordsNavGraph(restorePreviousSession = restorePreviousSession)
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun AppPreview() {
    ChordsApp()
}
