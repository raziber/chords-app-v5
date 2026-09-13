[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$targetScript = Join-Path $PSScriptRoot 'ensure-aws-access.ps1'
$tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
$tempDirectoryName = "chords-app-aws-test-" + [Guid]::NewGuid().ToString('N')
$tempDirectory = Join-Path $tempRoot $tempDirectoryName
$fakeAwsPath = Join-Path $tempDirectory 'aws.cmd'

try {
    New-Item -ItemType Directory -Path $tempDirectory | Out-Null
    Set-Content -LiteralPath $fakeAwsPath -Encoding Ascii -Value @'
@echo off
if "%~1"=="--version" (
  echo aws-cli/2.15.0 Windows 1>&2
  exit /b 0
)
echo fake AWS stderr 1>&2
exit /b 1
'@

    $originalPath = $env:PATH
    $originalLocalAppData = $env:LOCALAPPDATA
    try {
        $env:PATH = $tempDirectory + [System.IO.Path]::PathSeparator + $originalPath
        # Keep an installed per-user CLI from taking precedence over the fake.
        $env:LOCALAPPDATA = $tempDirectory
        $previousErrorActionPreference = $ErrorActionPreference
        try {
            # The child is expected to return one; capture its error stream as test data.
            $ErrorActionPreference = 'Continue'
            $output = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $targetScript 2>&1
            $exitCode = $LASTEXITCODE
        }
        finally {
            $ErrorActionPreference = $previousErrorActionPreference
        }
    }
    finally {
        $env:PATH = $originalPath
        $env:LOCALAPPDATA = $originalLocalAppData
    }

    if ($exitCode -ne 1) {
        throw "Expected the unavailable-credentials exit code 1, got $exitCode."
    }
    $outputText = $output -join [Environment]::NewLine
    if ($outputText -notmatch 'AWS credentials for profile') {
        throw 'The preflight did not reach its actionable credentials failure.'
    }
    if ($outputText -match 'fake AWS stderr') {
        throw 'Native AWS stderr escaped the silent status check.'
    }

    Write-Host 'AWS native-stderr regression check: passed'
}
finally {
    if (Test-Path -LiteralPath $tempDirectory) {
        $resolvedTempRoot = (Resolve-Path -LiteralPath $tempRoot).Path.TrimEnd('\')
        $resolvedTempDirectory = (Resolve-Path -LiteralPath $tempDirectory).Path.TrimEnd('\')
        $expectedPrefix = $resolvedTempRoot + [System.IO.Path]::DirectorySeparatorChar
        if (
            [System.IO.Path]::GetFileName($resolvedTempDirectory) -eq $tempDirectoryName -and
            $resolvedTempDirectory.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)
        ) {
            Remove-Item -LiteralPath $resolvedTempDirectory -Recurse -Force
        }
        else {
            throw 'Refusing to remove an unverified temporary test directory.'
        }
    }
}
