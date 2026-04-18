param(
    [string]$PackageName = "com.raziber.chordsapp",
    [string]$MainActivity = ".MainActivity"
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

Write-Host "Using device: $serial"

Write-Host "Building debug APK..."
.\gradlew.bat assembleDebug

$apkPath = Join-Path $PSScriptRoot "..\app\build\outputs\apk\debug\app-debug.apk"
$apkPath = [System.IO.Path]::GetFullPath($apkPath)

if (-not (Test-Path $apkPath)) {
    throw "APK not found at: $apkPath"
}

Write-Host "Installing APK..."
adb -s $serial install -r $apkPath

Write-Host "Launching app..."
adb -s $serial shell am start -n "$PackageName/$MainActivity"

Write-Host "Done."