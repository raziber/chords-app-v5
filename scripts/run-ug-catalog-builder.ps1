param(
    [Parameter(Mandatory = $true)]
    [string]$ListUrlTemplate,

    [string]$RunName = "",
    [string]$OutRoot = "docs\fetches\catalog-runs",
    [string]$SongsDb = "docs\fetches\db\songs.sqlite",
    [string]$ListsDb = "docs\fetches\db\lists.sqlite",
    [int]$StartPage = 1,
    [int]$MaxPages = 0,
    [double]$PageGapSeconds = 3.0,
    [double]$SongGapSeconds = 3.0,
    [int]$ListRetryRounds = 5,
    [int]$SongRetryRounds = 5,
    [int]$TimeoutSeconds = 60,
    [int]$LimitSongs = 0,
    [switch]$SkipSongFetch,
    [switch]$NoSeedJsonl,
    [switch]$SeedOnly
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $Root
$env:PYTHONDONTWRITEBYTECODE = "1"
$env:PYTHONUTF8 = "1"

$argsList = @(
    ".\tools\ug_catalog_builder.py",
    $ListUrlTemplate,
    "--out-root", $OutRoot,
    "--songs-db", $SongsDb,
    "--lists-db", $ListsDb,
    "--start-page", "$StartPage",
    "--max-pages", "$MaxPages",
    "--page-gap-seconds", "$PageGapSeconds",
    "--song-gap-seconds", "$SongGapSeconds",
    "--list-retry-rounds", "$ListRetryRounds",
    "--song-retry-rounds", "$SongRetryRounds",
    "--timeout-seconds", "$TimeoutSeconds"
)

if ($RunName) {
    $argsList += @("--run-name", $RunName)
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

python @argsList
exit $LASTEXITCODE
