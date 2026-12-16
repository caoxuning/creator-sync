. "$PSScriptRoot/../scripts/common.ps1"
if (!(Get-Command Get-OwnedProcessTree -ErrorAction SilentlyContinue)) { throw 'ASSERTION FAILED: owned process-tree tracking must exist.' }
if (!(Get-Command Stop-OwnedProcessTree -ErrorAction SilentlyContinue)) { throw 'ASSERTION FAILED: owned process-tree shutdown must exist.' }
if (!(Get-Command Test-SnapshotProcessIdentity -ErrorAction SilentlyContinue)) { throw 'ASSERTION FAILED: snapshot-to-live PID reuse protection must exist.' }
$selfProcess = Get-Process -Id $PID
$matchingSnapshot = @{ProcessId=$PID;CreationDate=$selfProcess.StartTime}
$reusedSnapshot = @{ProcessId=$PID;CreationDate=$selfProcess.StartTime.AddMinutes(-1)}
if (!(Test-SnapshotProcessIdentity $selfProcess $matchingSnapshot)) { throw 'ASSERTION FAILED: matching live snapshot was rejected.' }
if (Test-SnapshotProcessIdentity $selfProcess $reusedSnapshot) { throw 'ASSERTION FAILED: reused unrelated PID was adopted.' }
$fixture = Join-Path $PSScriptRoot 'fixtures/process-parent.ps1'
$parent = Start-Process -FilePath 'C:\Program Files\PowerShell\7\pwsh.exe' -ArgumentList @('-NoLogo','-NoProfile','-NonInteractive','-File',"`"$fixture`"") -WindowStyle Hidden -PassThru
$record = @{id=$parent.Id;started=$parent.StartTime.ToUniversalTime().ToString('o')}
try {
    Start-Sleep -Seconds 2
    $tree = @(Get-OwnedProcessTree @($record))
    if ($tree.Count -lt 2) { throw 'ASSERTION FAILED: parent and descendant must both be tracked.' }
    $persisted = $record | ConvertTo-Json | ConvertFrom-Json
    if (@(Get-OwnedProcessTree @($persisted)).Count -lt 2) { throw 'ASSERTION FAILED: persisted JSON process timestamps must round-trip.' }
    Stop-OwnedProcessTree @($persisted)
    foreach ($item in $tree) {
        $p = Get-Process -Id $item.id -ErrorAction SilentlyContinue
        if (Test-ProcessIdentity $p $item) { throw 'ASSERTION FAILED: owned descendant survived shutdown.' }
    }
    $self = Get-Process -Id $PID
    $stale = @{id=$PID;started='2000-01-01T00:00:00.0000000Z'}
    if (@(Get-OwnedProcessTree @($stale)).Count -ne 0) { throw 'ASSERTION FAILED: reused PID must not be accepted.' }
    Write-Host 'PASS: owned parent/descendant stop and stale process identity protection.'
} finally { Stop-OwnedProcessTree @($record) }
