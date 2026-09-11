param(
    [string]$ListUrlTemplate = "",

    [string]$ListName = "",
    [string]$ListsFile = "",
    [string]$OutRoot = "docs\fetches\catalog-lists",
    [string]$SongsDb = "docs\fetches\db\songs.sqlite",
    [string]$ListsDb = "docs\fetches\db\lists.sqlite",
    [int]$StartPage = 1,
    [int]$MaxPages = 0,
    [double]$PageGapSeconds = 1.5,
    [double]$SongGapSeconds = 1.5,
    [int]$ListRetryRounds = 24,
    [int]$SongRetryRounds = 8,
    [int]$QueueEntryRounds = 5,
    [double]$QueueRetrySleepSeconds = 60.0,
    [double]$BlockedRetryBackoffSeconds = 2.0,
    [double]$BlockedRetryBackoffMultiplier = 2.0,
    [double]$BlockedRetryMaxSeconds = 45.0,
    [int]$TimeoutSeconds = 60,
    [int]$LimitSongs = 0,
    [switch]$SkipSongFetch,
    [switch]$NoSeedJsonl,
    [switch]$SeedOnly,
    [switch]$StopOnListError
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $Root
$env:PYTHONDONTWRITEBYTECODE = "1"
$env:PYTHONUTF8 = "1"

$argsList = @(
    ".\tools\ug_catalog_builder.py",
    "--out-root", $OutRoot,
    "--songs-db", $SongsDb,
    "--lists-db", $ListsDb,
    "--start-page", "$StartPage",
    "--max-pages", "$MaxPages",
    "--page-gap-seconds", "$PageGapSeconds",
    "--song-gap-seconds", "$SongGapSeconds",
    "--list-retry-rounds", "$ListRetryRounds",
    "--song-retry-rounds", "$SongRetryRounds",
    "--queue-entry-rounds", "$QueueEntryRounds",
    "--queue-retry-sleep-seconds", "$QueueRetrySleepSeconds",
    "--blocked-retry-backoff-seconds", "$BlockedRetryBackoffSeconds",
    "--blocked-retry-backoff-multiplier", "$BlockedRetryBackoffMultiplier",
    "--blocked-retry-max-seconds", "$BlockedRetryMaxSeconds",
    "--timeout-seconds", "$TimeoutSeconds"
)

if ($ListUrlTemplate) {
    $argsList += $ListUrlTemplate
}
if ($ListName) {
    $argsList += @("--list-name", $ListName)
}
if ($ListsFile) {
    $argsList += @("--lists-file", $ListsFile)
}
if ($LimitSongs -gt 0) {
    $argsList += @("--limit-songs", "$LimitSongs")
}
if ($SkipSongFetch) {
    $argsList += "--skip-song-fetch"
}
if ($NoSeedJsonl) {
    $argsList += "--no-seed-jsonl"
}
if ($SeedOnly) {
    $argsList += "--seed-only"
}
if ($StopOnListError) {
    $argsList += "--stop-on-list-error"
}

python @argsList
exit $LASTEXITCODE
