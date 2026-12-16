Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -lt 7) { throw 'Run this project with PowerShell 7, not Windows PowerShell 5.1.' }
$ProjectRoot = Split-Path $PSScriptRoot -Parent

function Find-Docker {
    $command = Get-Command docker -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    foreach ($candidate in @(
        "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin\docker.exe",
        "$env:ProgramFiles\Docker\Docker\resources\bin\docker.exe"
    )) { if (Test-Path -LiteralPath $candidate) { return $candidate } }
    throw 'Docker is not installed. Install/start Docker Desktop first; no alternative database will be substituted.'
}

function Find-FreePort([int]$Start) {
    for ($p = $Start; $p -lt ($Start + 100); $p++) {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $p)
        try { $listener.Start(); return $p } catch [Net.Sockets.SocketException] { }
        finally { $listener.Stop() }
    }
    throw "No available local port near $Start."
}

function Read-LocalEnvironment {
    $file = Join-Path $ProjectRoot '.env'
    if (!(Test-Path -LiteralPath $file)) { throw 'Run scripts/setup.ps1 first.' }
    foreach ($line in [IO.File]::ReadAllLines($file)) {
        if ($line -match '^([A-Z_]+)=(.*)$') {
            [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process')
        }
    }
    $env:DATABASE_URL = "postgresql+psycopg://bcp:$($env:POSTGRES_PASSWORD)@127.0.0.1:$($env:DB_PORT)/bcp"
}

function Invoke-Checked([scriptblock]$Command) {
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "External command failed with exit code $LASTEXITCODE." }
}

function Test-ProcessIdentity($Process, $Record) {
    if (!$Process) { return $false }
    return $Process.StartTime.ToUniversalTime().Ticks -eq ([datetime]$Record.started).ToUniversalTime().Ticks
}

function Test-SnapshotProcessIdentity($Process, $Snapshot) {
    if (!$Process -or !$Snapshot.CreationDate -or $Process.Id -ne $Snapshot.ProcessId) { return $false }
    # CIM timestamps have microsecond precision; Get-Process can retain one extra digit.
    $live = $Process.StartTime.ToUniversalTime().Ticks
    $captured = ([datetime]$Snapshot.CreationDate).ToUniversalTime().Ticks
    return ($live - $live % 10) -eq ($captured - $captured % 10)
}

function Get-OwnedProcessTree([object[]]$Records) {
    $known = @{}
    foreach ($item in $Records) {
        $p = Get-Process -Id $item.id -ErrorAction SilentlyContinue
        if (Test-ProcessIdentity $p $item) {
            $known[[int]$p.Id] = @{id=$p.Id;started=$p.StartTime.ToUniversalTime().ToString('o')}
        }
    }
    if ($known.Count -eq 0) { return }
    $snapshot = @(Get-CimInstance Win32_Process)
    do {
        $added = $false
        foreach ($child in $snapshot) {
            $parentId = [int]$child.ParentProcessId
            $childId = [int]$child.ProcessId
            if (!$known.ContainsKey($parentId) -or $known.ContainsKey($childId)) { continue }
            $p = Get-Process -Id $childId -ErrorAction SilentlyContinue
            if (!(Test-SnapshotProcessIdentity $p $child)) { continue }
            $parent = Get-Process -Id $parentId -ErrorAction SilentlyContinue
            if (!(Test-ProcessIdentity $parent $known[$parentId])) { continue }
            $parentStart = [datetime]::Parse($known[$parentId].started).ToUniversalTime()
            if ($p.StartTime.ToUniversalTime() -lt $parentStart) { continue }
            $known[$childId] = @{id=$p.Id;started=$p.StartTime.ToUniversalTime().ToString('o')}
            $added = $true
        }
    } while ($added)
    foreach ($item in $known.Values) { $item }
}

function Stop-OwnedProcessTree([object[]]$Records) {
    $tree = @(Get-OwnedProcessTree $Records)
    # Stop recorded roots before descendants so a development parent cannot respawn them.
    $ordered = @($tree | Sort-Object { ([datetime]$_.started).ToUniversalTime().Ticks })
    foreach ($item in $ordered) {
        $p = Get-Process -Id $item.id -ErrorAction SilentlyContinue
        if (Test-ProcessIdentity $p $item) {
            Stop-Process -Id $p.Id -ErrorAction SilentlyContinue
        }
    }
    for ($i=0; $i -lt 25; $i++) {
        $remaining = @($tree | Where-Object {
            $p = Get-Process -Id $_.id -ErrorAction SilentlyContinue
            Test-ProcessIdentity $p $_
        })
        if ($remaining.Count -eq 0) { return }
        Start-Sleep -Milliseconds 200
    }
    throw 'An owned process is still running; process records were preserved.'
}
