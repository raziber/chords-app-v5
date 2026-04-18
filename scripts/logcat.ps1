param(
    [string]$PackageName = "com.raziber.chordsapp",
    [string]$Serial = ""
)

$ErrorActionPreference = "Stop"

Write-Host "Checking ADB connection..."

$adbOutput = (adb devices | Out-String)
Write-Host $adbOutput

if ([string]::IsNullOrWhiteSpace($Serial)) {
    $match = [regex]::Match($adbOutput, '(?<serial>\S+)\s+device\b')

    if (-not $match.Success) {
        throw "No connected Android device found via ADB."
    }

    $Serial = $match.Groups["serial"].Value

    if ($Serial -eq "List") {
        throw "Failed to parse device serial from ADB output."
    }
}

Write-Host "Using device: $Serial"
Write-Host "Showing logcat for package: $PackageName"
Write-Host "Press Ctrl+C to stop."
Write-Host ""

adb -s $Serial logcat --pid=$(adb -s $Serial shell pidof -s $PackageName)