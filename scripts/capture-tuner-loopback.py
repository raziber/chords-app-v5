#!/usr/bin/env python3
"""
Play a generated tuner test WAV through the PC speakers while capturing the
Android app's TunerDebug logcat output.

Usage:
    python scripts/capture-tuner-loopback.py

Before starting, open the app's Tuner tab and place the phone where it can hear
the computer speakers. The script saves the WAV, raw logcat, parsed CSV, and a
short latency report under app/build/tmp/tuner-loopback by default.
"""

from __future__ import annotations

import argparse
import csv
import math
import os
import re
import struct
import subprocess
import sys
import time
import uuid
import wave
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path


SAMPLE_RATE = 48_000
A4_HZ = 440.0
A4_MIDI = 69
FRAME_SIZE = 4096
HOP_SIZE = 512
UI_EMIT_INTERVAL_MS = 33
GLIDE_START_MS = 500
GLIDE_END_MS = 1100
TOTAL_MS = 1800
NOTE_NAMES = ["C", "C\u266F", "D", "D\u266F", "E", "F", "F\u266F", "G", "G\u266F", "A", "A\u266F", "B"]


@dataclass
class ParsedFrame:
    elapsed_ms: int
    device_time: str
    capture: str
    sample_rate: int | None
    rms: float | None
    state: str
    note: str | None
    octave: int | None
    frequency_hz: float | None
    raw_cents: float | None
    smoothed_cents: float | None
    confidence: float | None
    candidates: str

    @property
    def raw_absolute_cents(self) -> float | None:
        return absolute_cents(self.note, self.octave, self.raw_cents)

    @property
    def smoothed_absolute_cents(self) -> float | None:
        return absolute_cents(self.note, self.octave, self.smoothed_cents)


def main() -> int:
    parser = argparse.ArgumentParser(description="Play a clean tuner WAV and capture Android TunerDebug logs.")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("app/build/tmp/tuner-loopback"),
        help="Directory for WAV/log/CSV/report artifacts.",
    )
    parser.add_argument("--serial", help="ADB device serial. Defaults to the first connected device.")
    parser.add_argument("--no-prompt", action="store_true", help="Do not wait for Enter before capture.")
    parser.add_argument("--no-play", action="store_true", help="Generate artifacts and capture logs without playing audio.")
    parser.add_argument("--tail-ms", type=int, default=1000, help="Extra logcat capture time after playback.")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[1]
    output_dir = (repo_root / args.output_dir).resolve() if not args.output_dir.is_absolute() else args.output_dir
    output_dir.mkdir(parents=True, exist_ok=True)

    capture_id = uuid.uuid4().hex[:10]
    wav_path = output_dir / "clean-a4-to-asharp-glide.wav"
    log_path = output_dir / f"loopback-{capture_id}.logcat.txt"
    csv_path = output_dir / f"loopback-{capture_id}.csv"
    report_path = output_dir / f"loopback-{capture_id}-report.txt"

    samples = generate_a4_to_asharp_glide()
    write_wav(wav_path, samples)

    serial = args.serial or first_adb_device()
    print(f"Device: {serial}")
    print(f"WAV: {wav_path}")

    if not args.no_prompt:
        print()
        print("Open the app's Tuner tab, put the phone near the PC speakers,")
        input("then press Enter to clear logs, play the WAV, and capture data...")

    run_adb(serial, "logcat", "-c")
    marker_start = f"loopback_start id={capture_id} wav={wav_path.name}"
    marker_end = f"loopback_end id={capture_id}"

    if args.no_play:
        print("Skipping playback because --no-play was passed.")
        run_adb(serial, "shell", "log", "-p", "d", "-t", "TunerDebug", marker_start)
    else:
        print("Playing WAV...")
        run_adb(serial, "shell", "log", "-p", "d", "-t", "TunerDebug", marker_start)
        play_wav(wav_path)

    time.sleep(max(args.tail_ms, 0) / 1000.0)
    run_adb(serial, "shell", "log", "-p", "d", "-t", "TunerDebug", marker_end)

    log_text = run_adb(
        serial,
        "logcat",
        "-d",
        "-v",
        "time",
        "-s",
        "TunerDebug:D",
        "*:S",
        text=True,
    )
    log_path.write_text(log_text, encoding="utf-8")

    frames = parse_frames_between_markers(log_text, capture_id)
    audio_onset_ms = estimate_audio_onset_ms(frames)
    write_csv(csv_path, frames, audio_onset_ms)
    report = build_report(
        capture_id=capture_id,
        wav_path=wav_path,
        log_path=log_path,
        csv_path=csv_path,
        frames=frames,
        audio_onset_ms=audio_onset_ms,
    )
    report_path.write_text(report, encoding="utf-8")

    print()
    print(report)
    print()
    print(f"Raw log: {log_path}")
    print(f"CSV:     {csv_path}")
    print(f"Report:  {report_path}")

    if not frames:
        print()
        print("No TunerDebug frames were captured. Make sure the app is open on the Tuner tab, then run again.")
        return 2

    return 0


def generate_a4_to_asharp_glide() -> list[float]:
    total_samples = int(SAMPLE_RATE * TOTAL_MS / 1000)
    samples: list[float] = []
    phase = 0.0
    for i in range(total_samples):
        time_ms = i * 1000.0 / SAMPLE_RATE
        if time_ms < GLIDE_START_MS:
            cents = 0.0
        elif time_ms > GLIDE_END_MS:
            cents = 100.0
        else:
            cents = (time_ms - GLIDE_START_MS) / (GLIDE_END_MS - GLIDE_START_MS) * 100.0

        frequency = A4_HZ * math.pow(2.0, cents / 1200.0)
        samples.append(0.72 * math.sin(phase))
        phase += 2.0 * math.pi * frequency / SAMPLE_RATE
    return samples


def write_wav(path: Path, samples: list[float]) -> None:
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for sample in samples:
            value = int(round(max(-1.0, min(1.0, sample)) * 32767))
            frames.extend(struct.pack("<h", value))
        wav.writeframes(bytes(frames))


def play_wav(path: Path) -> None:
    if os.name == "nt":
        import winsound

        winsound.PlaySound(str(path), winsound.SND_FILENAME)
        return

    players = [
        ("afplay", [str(path)]),
        ("aplay", [str(path)]),
        ("paplay", [str(path)]),
        ("ffplay", ["-nodisp", "-autoexit", "-loglevel", "quiet", str(path)]),
    ]
    for executable, args in players:
        if command_exists(executable):
            subprocess.run([executable, *args], check=True)
            return
    raise RuntimeError("No WAV player found. On Windows this script uses winsound automatically.")


def first_adb_device() -> str:
    result = subprocess.run(["adb", "devices"], check=True, capture_output=True, text=True)
    for line in result.stdout.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[1] == "device":
            return parts[0]
    raise RuntimeError("No connected Android device found via `adb devices`.")


def run_adb(serial: str, *args: str, text: bool = False) -> str:
    result = subprocess.run(
        ["adb", "-s", serial, *args],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    return result.stdout if text else ""


def parse_frames_between_markers(log_text: str, capture_id: str) -> list[ParsedFrame]:
    prefix = re.compile(
        r"(?P<stamp>\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3})\s+"
        r"(?P<level>[A-Z])/TunerDebug\(\s*\d+\):\s+(?P<message>.*)"
    )
    start_ms: int | None = None
    frames: list[ParsedFrame] = []

    for line in log_text.splitlines():
        match = prefix.match(line)
        if not match:
            continue

        stamp = match.group("stamp")
        message = match.group("message")
        stamp_ms = parse_logcat_stamp_ms(stamp)

        if f"loopback_start id={capture_id}" in message:
            start_ms = stamp_ms
            continue
        if f"loopback_end id={capture_id}" in message:
            break
        if start_ms is None or not message.startswith("frame "):
            continue

        frame = parse_frame_message(
            message=message,
            device_time=stamp,
            elapsed_ms=stamp_ms - start_ms,
        )
        if frame is not None and frame.elapsed_ms >= 0:
            frames.append(frame)

    return frames


def parse_logcat_stamp_ms(stamp: str) -> int:
    parsed = datetime.strptime(stamp, "%m-%d %H:%M:%S.%f")
    return (
        (((parsed.month * 31 + parsed.day) * 24 + parsed.hour) * 60 + parsed.minute) * 60
        + parsed.second
    ) * 1000 + parsed.microsecond // 1000


def parse_frame_message(message: str, device_time: str, elapsed_ms: int) -> ParsedFrame | None:
    pattern = re.compile(
        r"frame\s+(?P<capture>\S+)\s+sr=(?P<sr>\d+)\s+rms=(?P<rms>-?\d+(?:\.\d+)?)\s+"
        r"state=(?P<state>\w+)\s+out=(?P<out>\S+)\s+candidates=(?P<candidates>.*)"
    )
    match = pattern.match(message)
    if not match:
        return None

    output = parse_output(match.group("out"))
    return ParsedFrame(
        elapsed_ms=elapsed_ms,
        device_time=device_time,
        capture=match.group("capture").removeprefix("capture="),
        sample_rate=int(match.group("sr")),
        rms=float(match.group("rms")),
        state=match.group("state"),
        note=output["note"],
        octave=output["octave"],
        frequency_hz=output["frequency_hz"],
        raw_cents=output["raw_cents"],
        smoothed_cents=output["smoothed_cents"],
        confidence=output["confidence"],
        candidates=match.group("candidates"),
    )


def parse_output(output: str) -> dict[str, object]:
    result: dict[str, object] = {
        "note": None,
        "octave": None,
        "frequency_hz": None,
        "raw_cents": None,
        "smoothed_cents": None,
        "confidence": None,
    }

    parts = output.split("/")
    if len(parts) < 2 or parts[0] == "-":
        for part in parts:
            if part.startswith("conf="):
                result["confidence"] = parse_float(part.removeprefix("conf="))
        return result

    note_match = re.match(r"(?P<note>.+?)(?P<octave>-?\d+)$", parts[0])
    if note_match:
        result["note"] = note_match.group("note")
        result["octave"] = int(note_match.group("octave"))

    if parts[1].endswith("Hz"):
        result["frequency_hz"] = parse_float(parts[1][:-2])

    for part in parts[2:]:
        if part.startswith("smoothed="):
            result["smoothed_cents"] = parse_cents(part.removeprefix("smoothed="))
        elif part.startswith("raw="):
            result["raw_cents"] = parse_cents(part.removeprefix("raw="))
        elif part.startswith("conf="):
            result["confidence"] = parse_float(part.removeprefix("conf="))

    return result


def parse_float(value: str) -> float | None:
    try:
        return float(value)
    except ValueError:
        return None


def parse_cents(value: str) -> float | None:
    value = value.removesuffix("c")
    return parse_float(value)


def absolute_cents(note: str | None, octave: int | None, cents: float | None) -> float | None:
    if note is None or octave is None or cents is None:
        return None
    try:
        note_index = NOTE_NAMES.index(note)
    except ValueError:
        return None
    midi = (octave + 1) * 12 + note_index
    return (midi - A4_MIDI) * 100.0 + cents


def write_csv(path: Path, frames: list[ParsedFrame], audio_onset_ms: int | None) -> None:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "elapsedMs",
                "deviceTime",
                "capture",
                "sampleRate",
                "rms",
                "state",
                "note",
                "frequencyHz",
                "rawCents",
                "smoothedCents",
                "rawAbsoluteCents",
                "smoothedAbsoluteCents",
                "expectedAbsoluteCents",
                "expectedFromAudioOnsetAbsoluteCents",
                "confidence",
                "candidates",
            ]
        )
        for frame in frames:
            writer.writerow(
                [
                    frame.elapsed_ms,
                    frame.device_time,
                    frame.capture,
                    frame.sample_rate,
                    fmt(frame.rms),
                    frame.state,
                    f"{frame.note or ''}{frame.octave if frame.octave is not None else ''}",
                    fmt(frame.frequency_hz),
                    fmt(frame.raw_cents),
                    fmt(frame.smoothed_cents),
                    fmt(frame.raw_absolute_cents),
                    fmt(frame.smoothed_absolute_cents),
                    fmt(expected_absolute_cents_at(frame.elapsed_ms)),
                    fmt(
                        expected_absolute_cents_at(frame.elapsed_ms - audio_onset_ms)
                        if audio_onset_ms is not None
                        else None
                    ),
                    fmt(frame.confidence),
                    frame.candidates,
                ]
            )


def build_report(
    capture_id: str,
    wav_path: Path,
    log_path: Path,
    csv_path: Path,
    frames: list[ParsedFrame],
    audio_onset_ms: int | None,
) -> str:
    raw_25_delay = delay_to_absolute_cents(frames, target=25.0, expected_ms=expected_crossing_ms(25.0), raw=True)
    smoothed_25_delay = delay_to_absolute_cents(
        frames,
        target=25.0,
        expected_ms=expected_crossing_ms(25.0),
        raw=False,
    )
    note_switch_delay = delay_to_note(frames, note="A\u266F", octave=4, expected_ms=expected_crossing_ms(50.0))
    audio_expected_25_ms = expected_after_onset(audio_onset_ms, expected_crossing_ms(25.0))
    audio_expected_note_switch_ms = expected_after_onset(audio_onset_ms, expected_crossing_ms(50.0))
    audio_raw_25_delay = delay_to_absolute_cents(
        frames,
        target=25.0,
        expected_ms=audio_expected_25_ms,
        raw=True,
    )
    audio_smoothed_25_delay = delay_to_absolute_cents(
        frames,
        target=25.0,
        expected_ms=audio_expected_25_ms,
        raw=False,
    )
    audio_note_switch_delay = delay_to_note(
        frames,
        note="A\u266F",
        octave=4,
        expected_ms=audio_expected_note_switch_ms,
    )
    first_lock = next((frame.elapsed_ms for frame in frames if frame.note is not None), None)
    capture = next((frame.capture for frame in frames if frame.capture), "unknown")

    return "\n".join(
        [
            f"captureId={capture_id}",
            f"wav={wav_path}",
            f"log={log_path}",
            f"csv={csv_path}",
            f"capture={capture}",
            f"frameSize={FRAME_SIZE}",
            f"hopSize={HOP_SIZE}",
            f"uiEmitIntervalMs={UI_EMIT_INTERVAL_MS}",
            f"sampleRate={SAMPLE_RATE}",
            f"framesCaptured={len(frames)}",
            f"firstLockMs={none_or_int(first_lock)}",
            f"firstLockFromAudioOnsetMs={relative_ms(first_lock, audio_onset_ms)}",
            f"audioOnsetMs={none_or_int(audio_onset_ms)}",
            f"glideStartMs={GLIDE_START_MS}",
            f"glideEndMs={GLIDE_END_MS}",
            f"expected25cMs={expected_crossing_ms(25.0)}",
            f"expectedNearestNoteSwitchMs={expected_crossing_ms(50.0)}",
            f"raw25DelayMs={none_or_int(raw_25_delay)}",
            f"smoothed25DelayMs={none_or_int(smoothed_25_delay)}",
            f"noteSwitchDelayMs={none_or_int(note_switch_delay)}",
            f"audioExpected25cMs={none_or_int(audio_expected_25_ms)}",
            f"audioExpectedNearestNoteSwitchMs={none_or_int(audio_expected_note_switch_ms)}",
            f"audioRaw25DelayMs={none_or_int(audio_raw_25_delay)}",
            f"audioSmoothed25DelayMs={none_or_int(audio_smoothed_25_delay)}",
            f"audioNoteSwitchDelayMs={none_or_int(audio_note_switch_delay)}",
        ]
    )


def estimate_audio_onset_ms(frames: list[ParsedFrame]) -> int | None:
    rms_values = [frame.rms for frame in frames if frame.rms is not None]
    if not rms_values:
        return None

    early_values = rms_values[: min(3, len(rms_values))]
    noise_floor = sorted(early_values)[len(early_values) // 2]
    threshold = max(0.006, noise_floor * 2.5)
    for frame in frames:
        if frame.rms is not None and frame.rms >= threshold:
            return frame.elapsed_ms
    return None


def delay_to_absolute_cents(
    frames: list[ParsedFrame],
    target: float,
    expected_ms: int | None,
    raw: bool,
) -> int | None:
    if expected_ms is None:
        return None

    for frame in frames:
        value = frame.raw_absolute_cents if raw else frame.smoothed_absolute_cents
        if frame.elapsed_ms >= expected_ms and value is not None and value >= target:
            return frame.elapsed_ms - expected_ms
    return None


def delay_to_note(frames: list[ParsedFrame], note: str, octave: int, expected_ms: int | None) -> int | None:
    if expected_ms is None:
        return None

    for frame in frames:
        if frame.elapsed_ms >= expected_ms and frame.note == note and frame.octave == octave:
            return frame.elapsed_ms - expected_ms
    return None


def expected_after_onset(audio_onset_ms: int | None, expected_ms: int) -> int | None:
    return None if audio_onset_ms is None else audio_onset_ms + expected_ms


def expected_crossing_ms(absolute_cents: float) -> int:
    return int(round(GLIDE_START_MS + (GLIDE_END_MS - GLIDE_START_MS) * absolute_cents / 100.0))


def expected_absolute_cents_at(elapsed_ms: int) -> float:
    if elapsed_ms <= GLIDE_START_MS:
        return 0.0
    if elapsed_ms >= GLIDE_END_MS:
        return 100.0
    return (elapsed_ms - GLIDE_START_MS) / (GLIDE_END_MS - GLIDE_START_MS) * 100.0


def command_exists(name: str) -> bool:
    return subprocess.run(
        ["where" if os.name == "nt" else "which", name],
        capture_output=True,
        text=True,
    ).returncode == 0


def fmt(value: float | int | None) -> str:
    if value is None:
        return ""
    return f"{value:.3f}" if isinstance(value, float) else str(value)


def none_or_int(value: int | None) -> str:
    return "" if value is None else str(value)


def relative_ms(value: int | None, origin: int | None) -> str:
    if value is None or origin is None:
        return ""
    return str(value - origin)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        raise SystemExit(130)
    except Exception as exc:
        print(f"error: {exc}", file=sys.stderr)
        raise SystemExit(1)
