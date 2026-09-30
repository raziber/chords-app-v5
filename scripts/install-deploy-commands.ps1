[CmdletBinding()]
param(
    [string[]]$ProfilePath
)

$ErrorActionPreference = 'Stop'

$modulePath = Join-Path $PSScriptRoot 'ChordsDeploy.psm1'
$escapedModulePath = $modulePath.Replace("'", "''")
$startMarker = '# >>> chords-app-v5 deployment commands >>>'
$endMarker = '# <<< chords-app-v5 deployment commands <<<'
$profileBlock = @"
$startMarker
Import-Module '$escapedModulePath' -Force -DisableNameChecking
$endMarker
"@

$documentsRoot = [Environment]::GetFolderPath('MyDocuments')
$profilePaths = if ($ProfilePath) {
    $ProfilePath
}
else {
    @(
        (Join-Path $documentsRoot 'WindowsPowerShell\profile.ps1'),
        (Join-Path $documentsRoot 'WindowsPowerShell\Microsoft.PowerShell_profile.ps1'),
        (Join-Path $documentsRoot 'PowerShell\profile.ps1'),
        (Join-Path $documentsRoot 'PowerShell\Microsoft.PowerShell_profile.ps1')
    )
}

foreach ($profilePath in $profilePaths) {
    $profileDirectory = Split-Path -Parent $profilePath
    New-Item -ItemType Directory -Path $profileDirectory -Force | Out-Null

    $existingContent = if (Test-Path -LiteralPath $profilePath) {
        Get-Content -LiteralPath $profilePath -Raw
    }
    else {
        ''
    }

    $escapedStartMarker = [regex]::Escape($startMarker)
    $escapedEndMarker = [regex]::Escape($endMarker)
    $withoutExistingBlock = [regex]::Replace(
        $existingContent,
        "(?ms)^$escapedStartMarker\r?\n.*?^$escapedEndMarker\r?\n?",
        ''
    ).TrimEnd()

    $newContent = if ($withoutExistingBlock) {
        "$withoutExistingBlock`r`n`r`n$profileBlock`r`n"
    }
    else {
        "$profileBlock`r`n"
    }

    Set-Content -LiteralPath $profilePath -Value $newContent -Encoding UTF8
    Write-Host "Installed deploy-dev and deploy-prod in $profilePath"
}

Write-Host 'Open a new PowerShell session to use the commands.'
