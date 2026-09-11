param(
    [string]$SongsDb = "docs\fetches\db\songs.sqlite",
    [string]$ListsDb = "docs\fetches\db\lists.sqlite",
    [string]$ProgressPath = "docs\fetches\upload-progress.json",
    [string]$SummaryPath = "docs\fetches\upload-summary.json",
    [int]$ContentVersion = 2,
    [int]$SongBatchSize = 25,
    [int]$BatchSize = 100,
    [int]$RawBatchSize = 20,
    [int]$TimeoutSeconds = 60,
    [int]$Retries = 2,
    [int]$MaxSongs = 0,
    [int]$MaxLists = 0,
    [switch]$DryRun,
    [switch]$SkipSongs,
    [switch]$SkipRaw,
    [switch]$SkipLists,
    [switch]$RawOnly,
    [switch]$ResendSongs,
    [switch]$ResendRaw,
    [switch]$FullRawResponse,
    [switch]$FinishedListsOnly,
    [switch]$NoSnapshot
)

$ErrorActionPreference = "Stop"

$argsList = @(
    "tools\upload_ug_fetches_to_supabase.py",
    "--songs-db", $SongsDb,
    "--lists-db", $ListsDb,
    "--progress-path", $ProgressPath,
    "--summary-path", $SummaryPath,
    "--content-version", "$ContentVersion",
    "--song-batch-size", "$SongBatchSize",
    "--batch-size", "$BatchSize",
    "--raw-batch-size", "$RawBatchSize",
    "--timeout-seconds", "$TimeoutSeconds",
    "--retries", "$Retries"
)

if ($MaxSongs -gt 0) {
    $argsList += @("--max-songs", "$MaxSongs")
}
if ($MaxLists -gt 0) {
    $argsList += @("--max-lists", "$MaxLists")
}
if ($DryRun) {
    $argsList += "--dry-run"
}
if ($SkipSongs) {
    $argsList += "--skip-songs"
}
if ($SkipRaw) {
    $argsList += "--skip-raw"
}
if ($SkipLists) {
    $argsList += "--skip-lists"
}
if ($RawOnly) {
    $argsList += "--raw-only"
}
if ($ResendSongs) {
    $argsList += "--resend-songs"
}
if ($ResendRaw) {
    $argsList += "--resend-raw"
}
if ($FullRawResponse) {
    $argsList += "--full-raw-response"
}
if ($FinishedListsOnly) {
    $argsList += "--finished-lists-only"
}
if ($NoSnapshot) {
    $argsList += "--no-snapshot"
}

python @argsList
exit $LASTEXITCODE
