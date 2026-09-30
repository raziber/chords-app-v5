[CmdletBinding()]
param(
    [switch]$ConfirmProduction,
    [string]$RepositoryRoot = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = 'Stop'

if (-not $ConfirmProduction) {
    throw 'Production deployment requires -ConfirmProduction.'
}

$repositoryRoot = [System.IO.Path]::GetFullPath($RepositoryRoot)
$webRoot = Join-Path $repositoryRoot 'web'
$distRoot = Join-Path $webRoot 'dist'
$publishWorktree = Join-Path ([System.IO.Path]::GetTempPath()) ("chords-gh-pages-{0}" -f [guid]::NewGuid().ToString('N'))

function Invoke-Git {
    param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Arguments)

    & git -c "safe.directory=$($repositoryRoot.Replace('\', '/'))" @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "git $($Arguments -join ' ') failed with exit code $LASTEXITCODE."
    }
}

Push-Location $repositoryRoot
try {
    $sourceBranch = (& git -c "safe.directory=$($repositoryRoot.Replace('\', '/'))" branch --show-current).Trim()
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($sourceBranch)) {
        throw 'Could not determine the current Git branch.'
    }

    $status = & git -c "safe.directory=$($repositoryRoot.Replace('\', '/'))" status --porcelain
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not inspect the Git working tree.'
    }
    if ($status) {
        throw 'The working tree is not clean. Commit or stash all changes before deploying.'
    }

    Invoke-Git fetch origin main gh-pages
    if ($sourceBranch -eq 'main') {
        Write-Host 'Updating main...'
        Invoke-Git pull --ff-only origin main
    }
    else {
        Write-Host "Updating main and rebasing $sourceBranch..."
        Invoke-Git switch main
        Invoke-Git pull --ff-only origin main
        Invoke-Git switch $sourceBranch
        Invoke-Git rebase main

        $commitsAhead = (& git -c "safe.directory=$($repositoryRoot.Replace('\', '/'))" rev-list --count "main..$sourceBranch").Trim()
        if ($LASTEXITCODE -ne 0 -or [int]$commitsAhead -lt 1) {
            throw "$sourceBranch has no commits to release after rebasing onto main."
        }
    }

    Write-Host 'Running PWA tests...'
    Push-Location $webRoot
    try {
        & npm test
        if ($LASTEXITCODE -ne 0) {
            throw "npm test failed with exit code $LASTEXITCODE."
        }
    }
    finally {
        Pop-Location
    }

    Write-Host 'Building the GitHub Pages release...'
    & (Join-Path $webRoot 'scripts\build-live.ps1') -BasePath '/chords-app-v5/'
    if (-not (Test-Path -LiteralPath (Join-Path $distRoot 'index.html'))) {
        throw 'The production build did not create web/dist/index.html.'
    }

    if ($sourceBranch -ne 'main') {
        Write-Host 'Fast-forwarding main...'
        Invoke-Git switch main
        Invoke-Git merge --ff-only $sourceBranch
    }

    Write-Host 'Pushing main...'
    Invoke-Git push origin main

    Write-Host 'Publishing the production build to gh-pages...'
    Invoke-Git worktree add --detach $publishWorktree origin/gh-pages
    try {
        Get-ChildItem -LiteralPath $publishWorktree -Force |
            Where-Object Name -notin @('.git', 'dev') |
            Remove-Item -Recurse -Force

        Get-ChildItem -LiteralPath $distRoot -Force |
            Copy-Item -Destination $publishWorktree -Recurse -Force
        New-Item -ItemType File -Path (Join-Path $publishWorktree '.nojekyll') -Force | Out-Null

        Push-Location $publishWorktree
        try {
            Invoke-Git add --all
            $publishedChanges = & git -c "safe.directory=$($repositoryRoot.Replace('\', '/'))" status --porcelain
            if ($publishedChanges) {
                Invoke-Git commit -m "Deploy $sourceBranch to production"
                Invoke-Git push origin HEAD:gh-pages
            }
            else {
                Write-Host 'The gh-pages branch already contains this build.'
            }
        }
        finally {
            Pop-Location
        }
    }
    finally {
        Push-Location $repositoryRoot
        try {
            & git -c "safe.directory=$($repositoryRoot.Replace('\', '/'))" worktree remove --force $publishWorktree | Out-Null
        }
        finally {
            Pop-Location
        }
    }

    Write-Host 'Production deployment complete: https://raziber.github.io/chords-app-v5/'
}
finally {
    Pop-Location
}
