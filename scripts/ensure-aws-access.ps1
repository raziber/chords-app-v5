[CmdletBinding()]
param(
    [switch]$Ensure
)

$ErrorActionPreference = 'Stop'
$ProfileName = 'chords-app'
$AwsCliUserPath = $null
$AwsCliSystemPath = $null
if ($env:LOCALAPPDATA) {
    $AwsCliUserPath = Join-Path $env:LOCALAPPDATA 'Programs\Amazon\AWSCLIV2\aws.exe'
}
if (${env:ProgramFiles}) {
    $AwsCliSystemPath = Join-Path ${env:ProgramFiles} 'Amazon\AWSCLIV2\aws.exe'
}

function Get-AwsCliDiscovery {
    $inaccessibleCandidatePaths = @()
    $candidates = @(
        $AwsCliUserPath,
        $AwsCliSystemPath
    )

    foreach ($candidate in $candidates) {
        try {
            if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf -ErrorAction Stop)) {
                return [pscustomobject]@{
                    Path = (Resolve-Path -LiteralPath $candidate -ErrorAction Stop).Path
                    InaccessibleCandidatePaths = @()
                }
            }
        }
        catch [System.UnauthorizedAccessException] {
            $inaccessibleCandidatePaths += $candidate
            continue
        }
        catch {
            throw
        }
    }

    $command = Get-Command aws -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($command) {
        return [pscustomobject]@{
            Path = $command.Source
            InaccessibleCandidatePaths = $inaccessibleCandidatePaths
        }
    }

    return [pscustomobject]@{
        Path = $null
        InaccessibleCandidatePaths = $inaccessibleCandidatePaths
    }
}

function Test-AwsCliV2 {
    param([Parameter(Mandatory)][string]$Path)

    $result = Invoke-AwsCliSilently -Path $Path -Arguments @('--version')
    return ($result.ExitCode -eq 0 -and ($result.Output -join ' ') -match 'aws-cli/2\.')
}

function Test-AwsAccess {
    param([Parameter(Mandatory)][string]$Path)

    $result = Invoke-AwsCliSilently -Path $Path -Arguments @(
        'sts', 'get-caller-identity', '--profile', $ProfileName, '--output', 'json', '--no-cli-pager'
    )
    $outputText = $result.Output -join [Environment]::NewLine
    return [pscustomobject]@{
        Available = $result.ExitCode -eq 0
        AccessDenied = $outputText -match 'UnauthorizedAccessException|Access is denied'
    }
}

function Invoke-AwsCliSilently {
    param(
        [Parameter(Mandatory)][string]$Path,
        [Parameter(Mandatory)][string[]]$Arguments
    )

    # Windows PowerShell 5.1 promotes native stderr to a terminating error when
    # ErrorActionPreference is Stop. Capture it while preserving the script's
    # strict error handling for every other operation.
    $previousErrorActionPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $output = & $Path @Arguments 2>&1
        return [pscustomobject]@{
            ExitCode = $LASTEXITCODE
            Output = $output
        }
    }
    finally {
        $ErrorActionPreference = $previousErrorActionPreference
    }
}

function Install-AwsCliV2ForCurrentUser {
    $downloadUri = 'https://awscli.amazonaws.com/AWSCLIV2-User.msi'
    $tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
    $tempDirectoryName = "chords-app-awscli-" + [Guid]::NewGuid().ToString('N')
    $tempDirectory = Join-Path $tempRoot $tempDirectoryName
    $installerPath = Join-Path $tempDirectory 'AWSCLIV2-User.msi'

    try {
        New-Item -ItemType Directory -Path $tempDirectory | Out-Null
        Write-Host 'Downloading the official AWS CLI v2 installer for the current user...'
        Invoke-WebRequest -Uri $downloadUri -OutFile $installerPath

        $signature = Get-AuthenticodeSignature -FilePath $installerPath
        if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Amazon') {
            throw 'The downloaded AWS CLI installer does not have a valid Amazon Authenticode signature.'
        }

        Write-Host 'Installing AWS CLI v2 for the current user...'
        $quotedInstallerPath = '"' + $installerPath + '"'
        $process = Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', $quotedInstallerPath, '/qn', '/norestart') -Wait -PassThru -WindowStyle Hidden
        if ($process.ExitCode -ne 0) {
            throw "AWS CLI installation failed with exit code $($process.ExitCode)."
        }
    }
    finally {
        if (Test-Path -LiteralPath $tempDirectory) {
            try {
                $resolvedTempRoot = (Resolve-Path -LiteralPath $tempRoot -ErrorAction Stop).Path.TrimEnd('\')
                $resolvedTempDirectory = (Resolve-Path -LiteralPath $tempDirectory -ErrorAction Stop).Path.TrimEnd('\')
                $expectedPrefix = $resolvedTempRoot + [System.IO.Path]::DirectorySeparatorChar
                $isExpectedDirectory = [System.IO.Path]::GetFileName($resolvedTempDirectory) -eq $tempDirectoryName
                $isWithinTempRoot = $resolvedTempDirectory.StartsWith(
                    $expectedPrefix,
                    [System.StringComparison]::OrdinalIgnoreCase
                )

                if ($isExpectedDirectory -and $isWithinTempRoot) {
                    Remove-Item -LiteralPath $resolvedTempDirectory -Recurse -Force -ErrorAction SilentlyContinue
                }
                else {
                    Write-Warning 'Skipped AWS CLI installer cleanup because the temporary directory failed validation.'
                }
            }
            catch {
                Write-Warning 'Skipped AWS CLI installer cleanup because the temporary directory could not be validated.'
            }
        }
    }
}

$awsDiscovery = Get-AwsCliDiscovery
$awsPath = $awsDiscovery.Path
if ($awsPath -and -not (Test-AwsCliV2 -Path $awsPath)) {
    $awsPath = $null
    $cliProblem = 'AWS CLI v2 is required; the discovered aws command is not v2.'
}
elseif (-not $awsPath) {
    $cliProblem = 'AWS CLI v2 was not found. Checked the current-user install path and PATH.'
}

if (-not $awsPath -and $awsDiscovery.InaccessibleCandidatePaths.Count -gt 0) {
    Write-Error 'AWS CLI was found at a candidate location but access was denied. Rerun the preflight with the workspace/sandbox permission escalation needed to read the current-user AWS installation; do not run -Ensure until that succeeds.'
    exit 1
}

if (-not $awsPath) {
    if (-not $Ensure) {
        Write-Error "$cliProblem Run powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1 -Ensure to install it for the current user."
        exit 1
    }

    Install-AwsCliV2ForCurrentUser
    $awsDiscovery = Get-AwsCliDiscovery
    $awsPath = $awsDiscovery.Path
    if (-not $awsPath -or -not (Test-AwsCliV2 -Path $awsPath)) {
        Write-Error 'AWS CLI v2 was installed but is not available yet. Open a new PowerShell session and run this command again.'
        exit 1
    }
}

$access = Test-AwsAccess -Path $awsPath
if ($access.Available) {
    Write-Host "AWS access for profile '$ProfileName' is available."
    exit 0
}

if ($access.AccessDenied) {
    Write-Error "AWS CLI could not read the '$ProfileName' profile in this environment. Rerun the preflight with the workspace/sandbox permission escalation needed to access AWS profile files; do not run -Ensure until that succeeds."
    exit 1
}

if (-not $Ensure) {
    Write-Error "AWS credentials for profile '$ProfileName' are unavailable or expired. Run powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1 -Ensure to sign in."
    exit 1
}

Write-Host "AWS credentials for profile '$ProfileName' need sign-in; opening AWS login..."
# Do not relay CLI output, which can include environment-specific sign-in URLs.
$loginResult = Invoke-AwsCliSilently -Path $awsPath -Arguments @('login', '--profile', $ProfileName, '--no-cli-pager')
if ($loginResult.ExitCode -ne 0) {
    Write-Error "AWS login failed for profile '$ProfileName'. Complete the browser sign-in if prompted, then run this command again."
    exit 1
}

$access = Test-AwsAccess -Path $awsPath
if (-not $access.Available) {
    Write-Error "AWS login completed but profile '$ProfileName' still cannot call STS. Check the profile's SSO/role permissions, then run this command again."
    exit 1
}

Write-Host "AWS access for profile '$ProfileName' is available."
