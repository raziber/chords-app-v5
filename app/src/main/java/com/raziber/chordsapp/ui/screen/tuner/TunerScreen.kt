package com.raziber.chordsapp.ui.screen.tuner

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.raziber.chordsapp.tuner.NoteMapper
import com.raziber.chordsapp.tuner.TunerEngine
import java.util.Locale
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

private const val GOOD_CENTS = 10
private const val START_ANGLE = -125f
private const val END_ANGLE = 125f
private const val CENTS_RANGE = 100f
private const val NOTE_CHANGE_CONFIRMATION_FRAMES = 2
private const val SIGNAL_LOSS_CONFIRMATION_FRAMES = 2

@Composable
fun TunerScreen(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val mainHandler = remember { Handler(Looper.getMainLooper()) }

    var hasAudioPermission by remember { mutableStateOf(context.hasRecordAudioPermission()) }
    var reading by remember { mutableStateOf<NoteMapper.Reading?>(null) }
    var displayCents by remember { mutableIntStateOf(0) }
    var lastNoteKey by remember { mutableStateOf<String?>(null) }
    var pendingNoteKey by remember { mutableStateOf<String?>(null) }
    var pendingNoteFrames by remember { mutableIntStateOf(0) }
    var missingSignalFrames by remember { mutableIntStateOf(0) }
    var smoothedCents by remember { mutableFloatStateOf(0f) }
    var engine by remember { mutableStateOf<TunerEngine?>(null) }

    fun applyReading(next: NoteMapper.Reading?) {
        if (next == null) {
            if (reading != null) {
                missingSignalFrames += 1
                if (missingSignalFrames < SIGNAL_LOSS_CONFIRMATION_FRAMES) return
            }
            reading = null
            displayCents = 0
            lastNoteKey = null
            pendingNoteKey = null
            pendingNoteFrames = 0
            missingSignalFrames = 0
            smoothedCents = 0f
            return
        }

        missingSignalFrames = 0
        val noteKey = "${next.name}${next.octave}"
        if (reading != null && noteKey != lastNoteKey) {
            if (noteKey == pendingNoteKey) {
                pendingNoteFrames += 1
            } else {
                pendingNoteKey = noteKey
                pendingNoteFrames = 1
            }
            if (pendingNoteFrames < NOTE_CHANGE_CONFIRMATION_FRAMES) return
        } else {
            pendingNoteKey = null
            pendingNoteFrames = 0
        }

        smoothedCents = if (noteKey != lastNoteKey) {
            next.cents.toFloat()
        } else {
            smoothedCents + (next.cents - smoothedCents) * 0.65f
        }
        lastNoteKey = noteKey
        pendingNoteKey = null
        pendingNoteFrames = 0
        displayCents = smoothedCents.roundToInt().coerceIn(-50, 50)
        reading = next.copy(cents = displayCents)
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        hasAudioPermission = granted
    }

    LaunchedEffect(Unit) {
        if (!hasAudioPermission) {
            permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    DisposableEffect(lifecycleOwner, hasAudioPermission) {
        fun startEngineIfGranted() {
            if (!context.hasRecordAudioPermission() || engine != null) return
            engine = TunerEngine { next ->
                mainHandler.post { applyReading(next) }
            }.also { it.start() }
        }

        fun stopEngine() {
            engine?.stop()
            engine = null
            applyReading(null)
        }

        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> {
                    hasAudioPermission = context.hasRecordAudioPermission()
                    startEngineIfGranted()
                }
                Lifecycle.Event.ON_STOP -> stopEngine()
                else -> Unit
            }
        }

        lifecycleOwner.lifecycle.addObserver(observer)
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
            startEngineIfGranted()
        }

        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            stopEngine()
        }
    }

    if (hasAudioPermission) {
        TunerContent(
            reading = reading,
            cents = displayCents,
            modifier = modifier,
        )
    } else {
        MicrophonePermissionPrompt(
            onRequestPermission = { permissionLauncher.launch(Manifest.permission.RECORD_AUDIO) },
            modifier = modifier,
        )
    }
}

@Composable
private fun TunerContent(
    reading: NoteMapper.Reading?,
    cents: Int,
    modifier: Modifier = Modifier,
) {
    val colorScheme = MaterialTheme.colorScheme
    val tunedColor = Color(0xFF64DDBB)

    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        TunerDial(
            reading = reading,
            cents = cents,
            tunedColor = tunedColor,
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1f),
        )
        Spacer(Modifier.height(14.dp))
        Text(
            text = reading?.let { "${it.name}${it.octave}  ${String.format(Locale.US, "%.1f Hz", it.frequency)}" }
                ?: "Listening",
            style = MaterialTheme.typography.bodyMedium,
            color = colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun MicrophonePermissionPrompt(
    onRequestPermission: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 32.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(
                Icons.Filled.Warning,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(40.dp),
            )
            Spacer(Modifier.height(12.dp))
            Text(
                text = "Microphone permission is required.",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(16.dp))
            FilledTonalButton(onClick = onRequestPermission) {
                Text("Allow microphone")
            }
        }
    }
}

@Composable
private fun TunerDial(
    reading: NoteMapper.Reading?,
    cents: Int,
    tunedColor: Color,
    modifier: Modifier = Modifier,
) {
    val colorScheme = MaterialTheme.colorScheme
    val hasSignal = reading != null
    val isInTune = hasSignal && abs(cents) <= GOOD_CENTS
    val needleColor = when {
        !hasSignal -> colorScheme.onSurfaceVariant
        isInTune -> tunedColor
        else -> colorScheme.primary
    }

    val arcColor = colorScheme.outlineVariant.copy(alpha = 0.8f)
    val tickColor = colorScheme.onSurfaceVariant
    val majorTickColor = colorScheme.onSurface
    val textColor = colorScheme.onSurface
    val mutedTextColor = colorScheme.onSurfaceVariant

    Canvas(modifier = modifier) {
        val center = Offset(size.width / 2f, size.height / 2f)
        val radius = min(size.width, size.height) / 2f - 28.dp.toPx()
        if (radius <= 0f) return@Canvas

        val arcTopLeft = Offset(center.x - radius, center.y - radius)
        val arcSize = Size(radius * 2f, radius * 2f)
        val sweep = END_ANGLE - START_ANGLE

        drawArc(
            color = arcColor,
            startAngle = START_ANGLE - 90f,
            sweepAngle = sweep,
            useCenter = false,
            topLeft = arcTopLeft,
            size = arcSize,
            style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round),
        )

        val goodStart = valueToAngle(-GOOD_CENTS.toFloat()) - 90f
        val goodSweep = valueToAngle(GOOD_CENTS.toFloat()) - valueToAngle(-GOOD_CENTS.toFloat())
        drawArc(
            color = tunedColor,
            startAngle = goodStart,
            sweepAngle = goodSweep,
            useCenter = false,
            topLeft = arcTopLeft,
            size = arcSize,
            style = Stroke(width = 8.dp.toPx(), cap = StrokeCap.Round),
            alpha = 0.9f,
        )

        for (centValue in -50..50 step 10) {
            val major = centValue == -50 || centValue == 0 || centValue == 50
            val angle = valueToAngle(centValue.toFloat())
            val outer = polar(center, radius, angle)
            val inner = polar(center, radius - if (major) 18.dp.toPx() else 12.dp.toPx(), angle)
            drawLine(
                color = if (major) majorTickColor else tickColor,
                start = outer,
                end = inner,
                strokeWidth = if (major) 2.5.dp.toPx() else 1.5.dp.toPx(),
                cap = StrokeCap.Round,
            )

            drawCenteredText(
                text = if (centValue > 0) "+$centValue" else "$centValue",
                center = polar(center, radius - 34.dp.toPx(), angle),
                color = mutedTextColor,
                textSizePx = 12.sp.toPx(),
                typeface = Typeface.DEFAULT,
            )
        }

        drawCenteredText(
            text = reading?.name ?: "--",
            center = center,
            color = textColor,
            textSizePx = radius * 0.58f,
            typeface = Typeface.create(Typeface.SERIF, Typeface.NORMAL),
        )

        val centsText = when {
            !hasSignal -> "listening..."
            cents > 0 -> "+$cents cents"
            else -> "$cents cents"
        }
        drawCenteredText(
            text = centsText,
            center = Offset(center.x, center.y + radius * 0.43f),
            color = if (isInTune) tunedColor else mutedTextColor,
            textSizePx = 16.sp.toPx(),
            typeface = Typeface.DEFAULT,
        )

        if (hasSignal) {
            val tip = polar(center, radius - 8.dp.toPx(), valueToAngle(cents.toFloat()))
            drawLine(
                color = needleColor,
                start = center,
                end = tip,
                strokeWidth = 3.dp.toPx(),
                cap = StrokeCap.Round,
            )
        }
    }
}

private fun Context.hasRecordAudioPermission(): Boolean =
    ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

private fun valueToAngle(cents: Float): Float =
    START_ANGLE + (cents + 50f) / CENTS_RANGE * (END_ANGLE - START_ANGLE)

private fun polar(center: Offset, radius: Float, angleDeg: Float): Offset {
    val radians = Math.toRadians((angleDeg - 90f).toDouble())
    return Offset(
        x = center.x + radius * cos(radians).toFloat(),
        y = center.y + radius * sin(radians).toFloat(),
    )
}

private fun DrawScope.drawCenteredText(
    text: String,
    center: Offset,
    color: Color,
    textSizePx: Float,
    typeface: Typeface,
) {
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        this.color = color.toArgb()
        textAlign = Paint.Align.CENTER
        textSize = textSizePx
        this.typeface = typeface
    }
    drawContext.canvas.nativeCanvas.drawText(
        text,
        center.x,
        center.y - (paint.ascent() + paint.descent()) / 2f,
        paint,
    )
}
