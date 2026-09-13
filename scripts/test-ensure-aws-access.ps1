[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$targetScript = Join-Path $PSScriptRoot 'ensure-aws-access.ps1'
$tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
$tempDirectoryName = "chords-app-aws-test-" + [Guid]::NewGuid().ToString('N')
$tempDirectory = Join-Path $tempRoot $tempDirectoryName
$fakeAwsPath = Join-Path $tempDirectory 'aws.cmd'

function Invoke-TargetPreflight {
    $previousErrorActionPreference = $ErrorActionPreference
    try {
        # The child is expected to return one; capture its error stream as test data.
        $ErrorActionPreference = 'Continue'
        $output = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $targetScript 2>&1
        return [pscustomobject]@{
            ExitCode = $LASTEXITCODE
            Output = $output
        }
    }
    finally {
        $ErrorActionPreference = $previousErrorActionPreference
    }
}

try {
    New-Item -ItemType Directory -Path $tempDirectory | Out-Null
    Set-Content -LiteralPath $fakeAwsPath -Encoding Ascii -Value @'
@echo off
if "%~1"=="--version" (
  echo aws-cli/2.15.0 Windows 1>&2
  exit /b 0
)
if "%FAKE_AWS_ACCESS_DENIED%"=="1" (
  echo Access is denied 1>&2
  exit /b 1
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
        $result = Invoke-TargetPreflight
    }
    finally {
        $env:PATH = $originalPath
        $env:LOCALAPPDATA = $originalLocalAppData
    }

    if ($result.ExitCode -ne 1) {
        throw "Expected the unavailable-credentials exit code 1, got $($result.ExitCode)."
    }
    $outputText = $result.Output -join [Environment]::NewLine
    if ($outputText -notmatch 'AWS credentials for profile') {
        throw 'The preflight did not reach its actionable credentials failure.'
    }
    if ($outputText -match 'fake AWS stderr') {
        throw 'Native AWS stderr escaped the silent status check.'
    }

    $originalFakeAccessDenied = $env:FAKE_AWS_ACCESS_DENIED
    try {
        $env:PATH = $tempDirectory + [System.IO.Path]::PathSeparator + $originalPath
        $env:LOCALAPPDATA = $tempDirectory
        $env:FAKE_AWS_ACCESS_DENIED = '1'
        $result = Invoke-TargetPreflight
    }
    finally {
        $env:PATH = $originalPath
        $env:LOCALAPPDATA = $originalLocalAppData
        if ($null -eq $originalFakeAccessDenied) {
            Remove-Item Env:FAKE_AWS_ACCESS_DENIED -ErrorAction SilentlyContinue
        }
        else {
            $env:FAKE_AWS_ACCESS_DENIED = $originalFakeAccessDenied
        }
    }
    $outputText = $result.Output -join [Environment]::NewLine
    if ($result.ExitCode -ne 1 -or $outputText -notmatch 'could not read the') {
        throw 'The preflight did not report sandbox/profile access denial safely.'
    }
    if ($outputText -match 'Access is denied') {
        throw 'Restricted-profile stderr escaped the silent status check.'
    }

    Write-Host 'AWS native-stderr and restricted-profile regression checks: passed'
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
