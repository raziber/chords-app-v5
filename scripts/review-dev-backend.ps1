[CmdletBinding()]
param(
    [string]$RepositoryRoot = (Split-Path -Parent $PSScriptRoot),
    [switch]$ActivateCognito
)

# Builds a dev change set wired to the live stack's shared data resources.
$ErrorActionPreference = 'Stop'
$region = 'eu-north-1'
$profile = 'chords-app'
$repositoryRoot = [System.IO.Path]::GetFullPath($RepositoryRoot)

$outputJson = & aws cloudformation describe-stacks --stack-name chords-app --region $region --profile $profile --query 'Stacks[0].Outputs' --output json --no-cli-pager
if ($LASTEXITCODE -ne 0) { throw 'Could not read production stack outputs.' }
$outputs = @{}
foreach ($item in (($outputJson -join "`n") | ConvertFrom-Json)) { $outputs[$item.OutputKey] = $item.OutputValue }

$sharedResources = [ordered]@{
    SharedSongsTableName = 'SongsTableName'
    SharedSongAliasesTableName = 'SongAliasesTableName'
    SharedSongSearchTableName = 'SongSearchTableName'
    SharedChordShapesTableName = 'ChordShapesTableName'
    SharedUserLibraryTableName = 'UserLibraryTableName'
    SharedCatalogPlaylistsTableName = 'CatalogPlaylistsTableName'
    SharedIngestionStateTableName = 'IngestionStateTableName'
    SharedArtistsTableName = 'ArtistsTableName'
    SharedContentBucketName = 'ContentBucketName'
}
$parameters = @('DataEnvironmentMode=production', 'EnableCognito=true')
if ($ActivateCognito) {
    $devOutputJson = & aws cloudformation describe-stacks --stack-name chords-app-dev --region $region --profile $profile --query 'Stacks[0].Outputs' --output json --no-cli-pager
    if ($LASTEXITCODE -ne 0) { throw 'Could not read development session outputs.' }
    $devOutputs = @{}
    foreach ($item in (($devOutputJson -join "`n") | ConvertFrom-Json)) { $devOutputs[$item.OutputKey] = $item.OutputValue }
    if (-not $devOutputs.SessionIssuer -or -not $devOutputs.SessionClientId) { throw 'Development Cognito outputs are missing.' }
    $providerStatus = & aws cloudformation list-stack-resources --stack-name chords-app-dev --region $region --profile $profile --query 'StackResourceSummaries[?LogicalResourceId==`GoogleIdentityProvider`].ResourceStatus' --output text --no-cli-pager
    if ($LASTEXITCODE -ne 0 -or $providerStatus -notmatch '^(CREATE|UPDATE)_COMPLETE$') { throw 'Configure the Google identity provider before activating Cognito.' }
    $parameters += "CognitoIssuer=$($devOutputs.SessionIssuer)", "CognitoClientId=$($devOutputs.SessionClientId)"
}
foreach ($entry in $sharedResources.GetEnumerator()) {
    $value = $outputs[$entry.Value]
    if ([string]::IsNullOrWhiteSpace($value)) { throw "Production stack output $($entry.Value) is missing." }
    $parameters += "$($entry.Key)=$value"
}
$playlistSharesTable = & aws cloudformation describe-stack-resource --stack-name chords-app --logical-resource-id PlaylistSharesTable --region $region --profile $profile --query 'StackResourceDetail.PhysicalResourceId' --output text --no-cli-pager
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($playlistSharesTable)) { throw 'Could not read the production playlist shares table.' }
$parameters += "SharedPlaylistSharesTableName=$($playlistSharesTable.Trim())"
$correctionsTable = & aws cloudformation list-stack-resources --stack-name chords-app --region $region --profile $profile --query 'StackResourceSummaries[?LogicalResourceId==`SongCorrectionsTable`].PhysicalResourceId' --output text --no-cli-pager
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the production song corrections table.' }
if (-not [string]::IsNullOrWhiteSpace($correctionsTable)) { $parameters += "SharedSongCorrectionsTableName=$($correctionsTable.Trim())" }

Push-Location (Join-Path $repositoryRoot 'aws')
try {
    & sam validate --lint
    if ($LASTEXITCODE -ne 0) { throw 'SAM validation failed.' }
    & sam build
    if ($LASTEXITCODE -ne 0) { throw 'SAM build failed.' }
    & sam deploy --template-file .aws-sam/build/template.yaml --stack-name chords-app-dev --region $region --profile $profile --resolve-s3 --capabilities CAPABILITY_IAM --parameter-overrides @parameters --no-execute-changeset --no-fail-on-empty-changeset --no-confirm-changeset
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the dev stack change set.' }
}
finally { Pop-Location }
