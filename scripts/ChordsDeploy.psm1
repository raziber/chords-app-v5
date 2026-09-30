<#
.SYNOPSIS
Provides short commands for the repository's checked-in deployment workflows.

.DESCRIPTION
The commands always resolve the repository relative to this module, so they can
be invoked from any working directory. Deployment validation and safety checks
remain the responsibility of the underlying scripts.
#>

$repositoryRoot = Split-Path -Parent $PSScriptRoot

function deploy-dev {
    [CmdletBinding()]
    param(
        [string]$ApiBaseUrl = ''
    )

    & (Join-Path $PSScriptRoot 'deploy-preview.ps1') -RepositoryRoot $repositoryRoot -ApiBaseUrl $ApiBaseUrl
}

function deploy-prod {
    [CmdletBinding()]
    param()

    & (Join-Path $PSScriptRoot 'deploy-production.ps1') -ConfirmProduction -RepositoryRoot $repositoryRoot
}

Export-ModuleMember -Function deploy-dev, deploy-prod
