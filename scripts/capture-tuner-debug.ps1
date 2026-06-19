param(
    [int]$Seconds = 20,
    [string]$OutputPath = "tuner-debug-log.txt"
)

$ErrorActionPreference = "Stop"

Write-Host "Checking ADB connection..."
$adbOutput = (adb devices | Out-String)
Write-Host $adbOutput

$match = [regex]::Match($adbOutput, '(?<serial>\S+)\s+device\b')
if (-not $match.Success) {
    throw "No connected Android device found via ADB."
}

$serial = $match.Groups["serial"].Value
if ($serial -eq "List") {
    throw "Failed to parse device serial from ADB output."
}

$resolvedOutputPath = [System.IO.Path]::GetFullPath($OutputPath)

Write-Host "Using device: $serial"
Write-Host "Clearing logcat..."
adb -s $serial logcat -c

Write-Host "Now keep the tuner screen open and play the test tone for $Seconds seconds..."
Start-Sleep -Seconds $Seconds

Write-Host "Saving tuner debug log to $resolvedOutputPath"
adb -s $serial logcat -d -v time -s "TunerDebug:D" "*:S" | Out-File -FilePath $resolvedOutputPath -Encoding utf8

Write-Host "Done."
