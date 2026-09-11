param(
    [string]$StateDirectory = (Join-Path $env:LOCALAPPDATA 'ChordsApp\migration-state'),
    [int]$WorkerProcessId = 0,
    [int]$PollSeconds = 30
)

$reportPath = Join-Path $StateDirectory 'chords-app-import-report.json'
$errorPath = Join-Path $StateDirectory 'chords-app-import-live.err.log'

Add-Type -AssemblyName PresentationFramework

function Show-MigrationNotification([string]$Title, [string]$Message, [string]$Icon) {
    [System.Windows.MessageBox]::Show($Message, $Title, 'OK', $Icon) | Out-Null
}

while ($true) {
    if (Test-Path -LiteralPath $reportPath) {
        try {
            $report = Get-Content -LiteralPath $reportPath -Raw | ConvertFrom-Json
            $failureCount = @($report.failures).Count
            if ($failureCount -eq 0) {
                Show-MigrationNotification 'Chords App migration complete' 'The Supabase backup import into AWS completed successfully.' 'Information'
            } else {
                Show-MigrationNotification 'Chords App migration finished with errors' "The import completed with $failureCount failure(s). Open chords-app-import-report.json for details." 'Warning'
            }
        } catch {
            Show-MigrationNotification 'Chords App migration report needs review' "The importer stopped and wrote a report that could not be read: $reportPath" 'Warning'
        }
        exit
    }

    if ($WorkerProcessId -gt 0 -and -not (Get-Process -Id $WorkerProcessId -ErrorAction SilentlyContinue)) {
        $details = if (Test-Path -LiteralPath $errorPath) { Get-Content -LiteralPath $errorPath -Tail 8 | Out-String } else { 'No error log was written.' }
        Show-MigrationNotification 'Chords App migration stopped' "The import process ended before a final report was created. Review the error log:`n$errorPath`n`n$details" 'Error'
        exit
    }

    Start-Sleep -Seconds $PollSeconds
}
