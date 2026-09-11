param(
    [string]$StateDirectory = (Join-Path $env:LOCALAPPDATA 'ChordsApp\migration-state'),
    [int]$PollSeconds = 5
)

Add-Type -AssemblyName PresentationFramework

$checkpointPath = Join-Path $StateDirectory 'chords-app-import-checkpoint.json'
$reportPath = Join-Path $StateDirectory 'chords-app-import-report.json'
$totals = [ordered]@{
    'chord_shape_catalog' = 66163
    'songs' = 43690
    'ug_raw_song_snapshots' = 41521
    'app_playlists' = 11
    'app_playlist_items' = 54488
}
$totalRecords = ($totals.Values | Measure-Object -Sum).Sum

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Title="Chords App AWS Migration" Width="520" Height="285" ResizeMode="NoResize" WindowStartupLocation="CenterScreen">
  <StackPanel Margin="22">
    <TextBlock Name="Status" FontSize="18" FontWeight="SemiBold" Text="Reading migration progress…" Margin="0,0,0,14" />
    <TextBlock Name="OverallLabel" Text="Overall" />
    <ProgressBar Name="Overall" Height="22" Minimum="0" Maximum="100" Margin="0,4,0,13" />
    <TextBlock Name="SongsLabel" Text="Songs" />
    <ProgressBar Name="Songs" Height="18" Minimum="0" Maximum="100" Margin="0,4,0,10" />
    <TextBlock Name="SnapshotsLabel" Text="Raw snapshots" />
    <ProgressBar Name="Snapshots" Height="18" Minimum="0" Maximum="100" Margin="0,4,0,12" />
    <TextBlock Name="Details" Foreground="DimGray" TextWrapping="Wrap" />
  </StackPanel>
</Window>
'@

$reader = New-Object System.Xml.XmlNodeReader $xaml
$window = [Windows.Markup.XamlReader]::Load($reader)
$status = $window.FindName('Status')
$overall = $window.FindName('Overall')
$overallLabel = $window.FindName('OverallLabel')
$songs = $window.FindName('Songs')
$songsLabel = $window.FindName('SongsLabel')
$snapshots = $window.FindName('Snapshots')
$snapshotsLabel = $window.FindName('SnapshotsLabel')
$details = $window.FindName('Details')

function Get-CursorValue($Cursors, [string]$Name) {
    $property = $Cursors.PSObject.Properties[$Name]
    if ($null -eq $property -or $null -eq $property.Value) { return [int64]0 }
    return [int64]$property.Value
}

$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromSeconds($PollSeconds)
$timer.Add_Tick({
    if (Test-Path -LiteralPath $reportPath) {
        $timer.Stop()
        $status.Text = 'Migration complete — see the completion notification.'
        $overall.Value = 100
        return
    }
    if (-not (Test-Path -LiteralPath $checkpointPath)) {
        $status.Text = 'Waiting for the migration checkpoint…'
        return
    }
    try {
        $checkpoint = Get-Content -LiteralPath $checkpointPath -Raw | ConvertFrom-Json
        $cursors = $checkpoint.cursors
        $completed = 0
        foreach ($name in $totals.Keys) {
            $value = [math]::Min((Get-CursorValue $cursors $name), [int64]$totals[$name])
            $completed += $value
        }
        $percent = if ($totalRecords) { [math]::Round(($completed / $totalRecords) * 100, 1) } else { 0 }
        $overall.Value = $percent
        $overallLabel.Text = "Overall: $completed of $totalRecords major records ($percent%)"
        $songCount = [math]::Min((Get-CursorValue $cursors 'songs'), [int64]$totals.songs)
        $songPercent = [math]::Round(($songCount / $totals.songs) * 100, 1)
        $songs.Value = $songPercent
        $songsLabel.Text = "Songs: $songCount of $($totals.songs) ($songPercent%)"
        $snapshotCount = [math]::Min((Get-CursorValue $cursors 'ug_raw_song_snapshots'), [int64]$totals.ug_raw_song_snapshots)
        $snapshotPercent = [math]::Round(($snapshotCount / $totals.ug_raw_song_snapshots) * 100, 1)
        $snapshots.Value = $snapshotPercent
        $snapshotsLabel.Text = "Raw snapshots: $snapshotCount of $($totals.ug_raw_song_snapshots) ($snapshotPercent%)"
        $status.Text = 'Importing backup into DynamoDB and S3…'
        $details.Text = 'The overall bar is an estimate based on the main imported tables. The final report is written only after all stages finish.'
    } catch {
        $status.Text = 'Waiting for a complete checkpoint update…'
    }
})
$window.Add_Closed({ $timer.Stop() })
$timer.Start()
$window.ShowDialog() | Out-Null
