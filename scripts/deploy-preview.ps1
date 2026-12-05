[CmdletBinding()]
param(
    [string]$RepositoryRoot = (Split-Path -Parent $PSScriptRoot),
    [string]$ApiBaseUrl = ''
)

$ErrorActionPreference = 'Stop'

$repositoryRoot = [System.IO.Path]::GetFullPath($RepositoryRoot)
$webRoot = Join-Path $repositoryRoot 'web'
$distRoot = Join-Path $webRoot 'dist'
$publishWorktree = Join-Path ([System.IO.Path]::GetTempPath()) ("chords-dev-pages-{0}" -f [guid]::NewGuid().ToString('N'))
$publishWorktree = [System.IO.Path]::GetFullPath($publishWorktree)
$tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
if (-not $publishWorktree.StartsWith($tempRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'The temporary publishing worktree is outside the temporary directory.'
}

function Invoke-Git {
    param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Arguments)

    & git -c "safe.directory=$($repositoryRoot.Replace('\', '/'))" @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "git $($Arguments -join ' ') failed with exit code $LASTEXITCODE."
    }
}

Push-Location $repositoryRoot
try {
    $branch = (& git -c "safe.directory=$($repositoryRoot.Replace('\', '/'))" branch --show-current).Trim()
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($branch)) {
        throw 'Could not determine the current Git branch.'
    }

    $status = & git -c "safe.directory=$($repositoryRoot.Replace('\', '/'))" status --porcelain
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not inspect the Git working tree.'
    }
    if ($status) {
        throw 'The working tree is not clean. Commit or stash all changes before deploying.'
    }

    $devApiOutput = & aws cloudformation describe-stacks --stack-name chords-app-dev --region eu-north-1 --profile chords-app --query 'Stacks[0].Outputs[?OutputKey==`ApiUrl`].OutputValue' --output text --no-cli-pager
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($devApiOutput)) {
        throw 'Could not read the ApiUrl output from chords-app-dev.'
    }
    $devApiUrl = $devApiOutput.Trim()
    $devDataMode = & aws cloudformation describe-stacks --stack-name chords-app-dev --region eu-north-1 --profile chords-app --query 'Stacks[0].Parameters[?ParameterKey==`DataEnvironmentMode`].ParameterValue' --output text --no-cli-pager
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($devDataMode) -or $devDataMode.Trim() -ne 'production') {
        throw 'The preview backend must use the shared production data resources.'
    }
    if (-not [string]::IsNullOrWhiteSpace($ApiBaseUrl) -and $ApiBaseUrl.TrimEnd('/') -ne $devApiUrl.TrimEnd('/')) {
        throw 'The preview API URL must match the ApiUrl output from chords-app-dev.'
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

    Write-Host 'Building the GitHub Pages development preview...'
    $buildScript = Join-Path $webRoot 'scripts\build-live.ps1'
    $issuer = & aws cloudformation describe-stacks --stack-name chords-app-dev --region eu-north-1 --profile chords-app --query 'Stacks[0].Parameters[?ParameterKey==`CognitoIssuer`].ParameterValue' --output text --no-cli-pager
    if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the development authentication configuration.' }
    $client = & aws cloudformation describe-stacks --stack-name chords-app-dev --region eu-north-1 --profile chords-app --query 'Stacks[0].Parameters[?ParameterKey==`CognitoClientId`].ParameterValue' --output text --no-cli-pager
    if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the development authentication client.' }
    if (($issuer -and -not $client) -or ($client -and -not $issuer)) { throw 'The development Cognito issuer and client must both be configured.' }
    & $buildScript -BasePath '/chords-app-v5/dev/' -ApiBaseUrl $devApiUrl -CognitoIssuer "$issuer" -CognitoClientId "$client"
    if (-not (Test-Path -LiteralPath (Join-Path $distRoot 'index.html'))) {
        throw 'The preview build did not create web/dist/index.html.'
    }

    Write-Host 'Publishing the development build to gh-pages/dev...'
    Invoke-Git fetch origin gh-pages
    Invoke-Git worktree add --detach $publishWorktree origin/gh-pages
    try {
        $devRoot = Join-Path $publishWorktree 'dev'
        if (Test-Path -LiteralPath $devRoot) {
            $resolvedDevRoot = (Resolve-Path -LiteralPath $devRoot).Path
            if (-not $resolvedDevRoot.StartsWith($publishWorktree.TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'The development publish directory is outside the temporary worktree.' }
            Remove-Item -LiteralPath $devRoot -Recurse -Force
        }
        New-Item -ItemType Directory -Path $devRoot | Out-Null
        Get-ChildItem -LiteralPath $distRoot -Force |
            Copy-Item -Destination $devRoot -Recurse -Force
        New-Item -ItemType File -Path (Join-Path $publishWorktree '.nojekyll') -Force | Out-Null

        Push-Location $publishWorktree
        try {
            Invoke-Git config user.name 'Chords App deployment'
            Invoke-Git config user.email 'chords-app-deployment@users.noreply.github.com'
            Invoke-Git add --all
            $publishedChanges = & git status --porcelain
            if ($publishedChanges) {
                Invoke-Git commit -m "Deploy $branch to development preview"
                Invoke-Git push origin HEAD:gh-pages
            }
            else {
                Write-Host 'The development preview already contains this build.'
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

    Write-Host 'Development deployment complete: https://raziber.github.io/chords-app-v5/dev/'
}
finally {
    Pop-Location
}
