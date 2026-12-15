[CmdletBinding()]
param(
    [string]$BasePath = '/',
    [string]$ApiBaseUrl = '',
    [string]$CognitoIssuer = '',
    [string]$CognitoClientId = ''
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($BasePath) -or -not $BasePath.StartsWith('/') -or -not $BasePath.EndsWith('/')) {
    throw 'BasePath must start and end with a slash, for example /chords-app-v5/.'
}

$webRoot = Split-Path -Parent $PSScriptRoot
$repositoryRoot = Split-Path -Parent $webRoot
$propertiesPath = Join-Path $repositoryRoot 'local.properties'

if (-not (Test-Path -LiteralPath $propertiesPath)) {
    throw "local.properties was not found at $propertiesPath. Add AWS_API_BASE_URL and GOOGLE_WEB_CLIENT_ID before building."
}

$properties = @{}
foreach ($line in Get-Content -LiteralPath $propertiesPath) {
    $trimmed = $line.Trim()
    if ([string]::IsNullOrWhiteSpace($trimmed) -or $trimmed.StartsWith('#') -or $trimmed.StartsWith('!')) {
        continue
    }

    $separator = $trimmed.IndexOf('=')
    if ($separator -le 0) {
        continue
    }

    $properties[$trimmed.Substring(0, $separator).Trim()] = $trimmed.Substring($separator + 1).Trim()
}

if ($BasePath -eq '/chords-app-v5/dev/' -and [string]::IsNullOrWhiteSpace($ApiBaseUrl)) {
    throw 'Development builds require -ApiBaseUrl from the chords-app-dev stack.'
}
# Cognito ID tokens are valid for one stack's authorizer only. Falling back to
# local.properties can call the other stack, and every fresh sign-in then returns 401.
if ((-not [string]::IsNullOrWhiteSpace($CognitoIssuer) -or -not [string]::IsNullOrWhiteSpace($CognitoClientId)) -and [string]::IsNullOrWhiteSpace($ApiBaseUrl)) {
    throw 'Cognito sign-in must be paired with -ApiBaseUrl from the same stack. Using a different API rejects every new token as an expired session.'
}
$resolvedApiBaseUrl = if ([string]::IsNullOrWhiteSpace($ApiBaseUrl)) { $properties['AWS_API_BASE_URL'] } else { $ApiBaseUrl.Trim() }
$googleClientId = $properties['GOOGLE_WEB_CLIENT_ID']

if ([string]::IsNullOrWhiteSpace($resolvedApiBaseUrl) -or [string]::IsNullOrWhiteSpace($googleClientId)) {
    throw 'local.properties must define non-empty AWS_API_BASE_URL and GOOGLE_WEB_CLIENT_ID values.'
}

$apiUri = $null
if (-not [Uri]::TryCreate($resolvedApiBaseUrl, [UriKind]::Absolute, [ref]$apiUri) -or $apiUri.Scheme -ne 'https' -or [string]::IsNullOrWhiteSpace($apiUri.Host)) {
    throw 'AWS_API_BASE_URL must be an absolute HTTPS URL.'
}

if ($googleClientId -notmatch '^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$') {
    throw 'GOOGLE_WEB_CLIENT_ID does not look like a Google OAuth web client ID.'
}

Push-Location $webRoot
try {
    # Vite reads these only for this build process. The script never writes a .env file.
    $env:VITE_AWS_API_BASE_URL = $resolvedApiBaseUrl
    $env:VITE_GOOGLE_WEB_CLIENT_ID = $googleClientId
    $env:VITE_COGNITO_ISSUER = $CognitoIssuer
    $env:VITE_COGNITO_CLIENT_ID = $CognitoClientId
    $env:VITE_BASE_PATH = $BasePath

    npm run build
    if ($LASTEXITCODE -ne 0) {
        throw "npm run build failed with exit code $LASTEXITCODE."
    }
}
finally {
    Remove-Item Env:\VITE_AWS_API_BASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:\VITE_GOOGLE_WEB_CLIENT_ID -ErrorAction SilentlyContinue
    Remove-Item Env:\VITE_COGNITO_ISSUER -ErrorAction SilentlyContinue
    Remove-Item Env:\VITE_COGNITO_CLIENT_ID -ErrorAction SilentlyContinue
    Remove-Item Env:\VITE_BASE_PATH -ErrorAction SilentlyContinue
    Pop-Location
}
