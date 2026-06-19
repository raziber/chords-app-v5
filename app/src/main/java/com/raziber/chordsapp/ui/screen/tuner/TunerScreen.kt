package com.raziber.chordsapp.ui.screen.tuner

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.clipRect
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
import com.raziber.chordsapp.tuner.TunerEngine
import com.raziber.chordsapp.tuner.TunerFrame
import com.raziber.chordsapp.tuner.TunerState
import java.util.Locale
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

private const val GOOD_CENTS = 10
private const val START_ANGLE = -125f
private const val END_ANGLE = 125f
private const val CENTS_RANGE = 100f
private const val TONE_HISTORY_WINDOW_MS = 3_000L
private const val TONE_HISTORY_MAX_POINTS = 120
private const val TONE_HISTORY_MIN_CENTS = -50f
private const val TONE_HISTORY_MAX_CENTS = 50f

private data class ToneHistoryPoint(
    val timestampMs: Long,
    val cents: Float?,
)

@Composable
fun TunerScreen(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val mainHandler = remember { Handler(Looper.getMainLooper()) }

    var hasAudioPermission by remember { mutableStateOf(context.hasRecordAudioPermission()) }
    var tunerFrame by remember {
        mutableStateOf(TunerFrame.silence(SystemClock.elapsedRealtime()))
    }
    var engine by remember { mutableStateOf<TunerEngine?>(null) }
    val toneHistory = remember { mutableStateListOf<ToneHistoryPoint>() }

    fun recordCents(cents: Float?) {
        val now = SystemClock.elapsedRealtime()
        toneHistory += ToneHistoryPoint(timestampMs = now, cents = cents)
        val cutoff = now - TONE_HISTORY_WINDOW_MS
        while (toneHistory.isNotEmpty() && toneHistory.first().timestampMs < cutoff) {
            toneHistory.removeAt(0)
        }
        while (toneHistory.size > TONE_HISTORY_MAX_POINTS) {
            toneHistory.removeAt(0)
        }
    }

    fun applyFrame(next: TunerFrame) {
        tunerFrame = next
        recordCents(next.plotCents())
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
                mainHandler.post { applyFrame(next) }
            }.also { it.start() }
        }

        fun stopEngine() {
            engine?.stop()
            engine = null
            applyFrame(TunerFrame.silence(SystemClock.elapsedRealtime()))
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
            frame = tunerFrame,
            toneHistory = toneHistory,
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
    frame: TunerFrame,
    toneHistory: List<ToneHistoryPoint>,
    modifier: Modifier = Modifier,
) {
    val colorScheme = MaterialTheme.colorScheme
    val tunedColor = Color(0xFF64DDBB)

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        TunerDial(
            frame = frame,
            tunedColor = tunedColor,
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1f),
        )
        if (frame.frequencyHz != null && frame.note != null && frame.octave != null) {
            Spacer(Modifier.height(14.dp))
            Text(
                text = "${frame.note}${frame.octave}  ${String.format(Locale.US, "%.1f Hz", frame.frequencyHz)}",
                style = MaterialTheme.typography.bodyMedium,
                color = colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
        Spacer(Modifier.height(14.dp))
        ToneHistoryPlot(
            points = toneHistory,
            modifier = Modifier
                .fillMaxWidth()
                .height(96.dp),
        )
    }
}

@Composable
private fun ToneHistoryPlot(
    points: List<ToneHistoryPoint>,
    modifier: Modifier = Modifier,
) {
    val colorScheme = MaterialTheme.colorScheme
    val lineColor = Color(0xFF64DDBB)
    val gridColor = colorScheme.outlineVariant.copy(alpha = 0.55f)
    val centerColor = colorScheme.primary.copy(alpha = 0.38f)
    val textColor = colorScheme.onSurfaceVariant
    val backgroundColor = colorScheme.surfaceVariant.copy(alpha = 0.34f)

    Canvas(modifier = modifier) {
        val corner = 8.dp.toPx()
        drawRoundRect(
            color = backgroundColor,
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(corner, corner),
        )

        val plotPaddingHorizontal = 12.dp.toPx()
        val plotPaddingTop = 12.dp.toPx()
        val plotPaddingBottom = 16.dp.toPx()
        val left = plotPaddingHorizontal
        val right = size.width - plotPaddingHorizontal
        val top = plotPaddingTop
        val bottom = size.height - plotPaddingBottom
        if (right <= left || bottom <= top) return@Canvas

        val now = points.lastOrNull()?.timestampMs ?: SystemClock.elapsedRealtime()
        val visiblePoints = points.filter { it.timestampMs >= now - TONE_HISTORY_WINDOW_MS }

        for (i in 0..2) {
            val y = top + (bottom - top) * i / 2f
            drawLine(
                color = gridColor,
                start = Offset(left, y),
                end = Offset(right, y),
                strokeWidth = 1.dp.toPx(),
            )
        }

        val centerY = yForCents(0f, top, bottom)
        drawLine(
            color = centerColor,
            start = Offset(left, centerY),
            end = Offset(right, centerY),
            strokeWidth = 1.5.dp.toPx(),
        )
        drawCenteredText(
            text = "0",
            center = Offset(right - 8.dp.toPx(), centerY - 8.dp.toPx()),
            color = textColor,
            textSizePx = 10.sp.toPx(),
            typeface = Typeface.DEFAULT,
        )

        clipRect(left = left, top = top, right = right, bottom = bottom) {
            var previous: Offset? = null
            visiblePoints.forEach { point ->
                val cents = point.cents
                if (cents == null) {
                    previous = null
                    return@forEach
                }
                val x = right - ((now - point.timestampMs).toFloat() / TONE_HISTORY_WINDOW_MS) * (right - left)
                val y = yForCents(cents.coerceIn(TONE_HISTORY_MIN_CENTS, TONE_HISTORY_MAX_CENTS), top, bottom)
                val current = Offset(x, y)
                previous?.let {
                    drawLine(
                        color = lineColor,
                        start = it,
                        end = current,
                        strokeWidth = 2.dp.toPx(),
                        cap = StrokeCap.Round,
                    )
                }
                previous = current
            }
        }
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
    frame: TunerFrame,
    tunedColor: Color,
    modifier: Modifier = Modifier,
) {
    val colorScheme = MaterialTheme.colorScheme
    val cents = frame.cents ?: 0f
    val hasSignal = frame.visibleCents() != null && frame.note != null
    val isInTune = hasSignal && frame.state == TunerState.InTune
    val needleAlpha = when {
        !hasSignal -> 0f
        frame.state == TunerState.Unstable -> 0.38f
        else -> frame.confidence.coerceIn(0.55f, 1f)
    }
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

        if (hasSignal) {
            val tip = polar(center, radius - 8.dp.toPx(), valueToAngle(cents))
            drawLine(
                color = needleColor.copy(alpha = needleAlpha),
                start = center,
                end = tip,
                strokeWidth = 3.dp.toPx(),
                cap = StrokeCap.Round,
            )
        }

        drawCenteredText(
            text = frame.note ?: "-",
            center = center,
            color = textColor,
            textSizePx = radius * 0.58f,
            typeface = Typeface.create(Typeface.SERIF, Typeface.NORMAL),
        )

        val centsText = when {
            !hasSignal -> null
            cents > 0f -> "+${formatCents(cents)}"
            else -> formatCents(cents)
        }
        if (centsText != null) {
            drawCenteredText(
                text = centsText,
                center = Offset(center.x, center.y + radius * 0.43f),
                color = if (isInTune) tunedColor else mutedTextColor,
                textSizePx = 16.sp.toPx(),
                typeface = Typeface.DEFAULT,
            )
        }
    }
}

private fun Context.hasRecordAudioPermission(): Boolean =
    ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

private fun TunerFrame.visibleCents(): Float? = when (state) {
    TunerState.Locked,
    TunerState.InTune,
    TunerState.Unstable -> cents
    TunerState.Silence,
    TunerState.Acquiring -> null
}

private fun TunerFrame.plotCents(): Float? = when (state) {
    TunerState.Locked,
    TunerState.InTune,
    TunerState.Unstable -> rawCents ?: cents
    TunerState.Silence,
    TunerState.Acquiring -> null
}

private fun formatCents(cents: Float): String =
    String.format(Locale.US, "%.1f", cents)

private fun valueToAngle(cents: Float): Float =
    START_ANGLE + (cents + 50f) / CENTS_RANGE * (END_ANGLE - START_ANGLE)

private fun yForCents(
    cents: Float,
    top: Float,
    bottom: Float,
): Float {
    val normalized = ((cents - TONE_HISTORY_MIN_CENTS) /
        (TONE_HISTORY_MAX_CENTS - TONE_HISTORY_MIN_CENTS)).coerceIn(0f, 1f)
    return bottom - normalized * (bottom - top)
}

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
