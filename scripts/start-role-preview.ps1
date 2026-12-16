. "$PSScriptRoot/common.ps1"
Set-Location -LiteralPath $ProjectRoot
Read-LocalEnvironment
$apiPort = 9002
$webPort = 9001
foreach ($port in @($apiPort, $webPort)) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $port is occupied. No existing process was stopped."
    }
}
$runtime = Join-Path $ProjectRoot '.runtime'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$pidFile = Join-Path $runtime 'processes.json'
$records = @()
if (Test-Path -LiteralPath $pidFile) { $records = @(Get-Content -LiteralPath $pidFile -Raw | ConvertFrom-Json) }
$env:API_BASE_URL = "http://127.0.0.1:$apiPort"
$env:APP_ORIGINS = "http://127.0.0.1:$webPort,http://localhost:$webPort"
$env:BCP_ISOLATED_PREVIEW = '1'
$python = Join-Path $ProjectRoot '.venv/Scripts/python.exe'
$next = Join-Path $ProjectRoot 'node_modules/next/dist/bin/next'
if (!(Test-Path -LiteralPath $python) -or !(Test-Path -LiteralPath $next)) { throw 'Project dependencies are missing; nothing was installed.' }
$apiDir = Join-Path $ProjectRoot 'apps/api'
$webDir = Join-Path $ProjectRoot 'apps/web'
$api = Start-Process -FilePath $python -ArgumentList @('-m','uvicorn','app.main:app','--app-dir',"`"$apiDir`"",'--host','127.0.0.1','--port',"$apiPort",'--no-access-log') -WorkingDirectory $ProjectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtime 'role-api-9002.out.log') -RedirectStandardError (Join-Path $runtime 'role-api-9002.err.log') -PassThru
$records += @{id=$api.Id;started=$api.StartTime.ToUniversalTime().ToString('o')}
[IO.File]::WriteAllText($pidFile, (ConvertTo-Json -InputObject @($records)), [Text.UTF8Encoding]::new($false))
$web = Start-Process -FilePath (Get-Command node).Source -ArgumentList @("`"$next`"",'dev',"`"$webDir`"",'--hostname','127.0.0.1','--port',"$webPort") -WorkingDirectory $ProjectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtime 'role-web-9001.out.log') -RedirectStandardError (Join-Path $runtime 'role-web-9001.err.log') -PassThru
$newRecords = @(@{id=$api.Id;started=$api.StartTime.ToUniversalTime().ToString('o')},@{id=$web.Id;started=$web.StartTime.ToUniversalTime().ToString('o')})
$records += $newRecords[1]
[IO.File]::WriteAllText($pidFile, (ConvertTo-Json -InputObject @($records)), [Text.UTF8Encoding]::new($false))
$ready = $false
for ($i = 0; $i -lt 45; $i++) {
    try {
        $a = Invoke-WebRequest "http://127.0.0.1:$apiPort/health/ready" -TimeoutSec 2
        $w = Invoke-WebRequest "http://127.0.0.1:$webPort/login" -TimeoutSec 4
        if ($a.StatusCode -eq 200 -and $w.StatusCode -eq 200) { $ready = $true; break }
    } catch { Start-Sleep -Seconds 2 }
}
if (!$ready) { throw 'Preview did not become ready; inspect .runtime/role-*.log. Started processes remain recorded.' }
$records = @($records) + @(Get-OwnedProcessTree $newRecords)
$records = @($records | Sort-Object -Property id -Unique)
[IO.File]::WriteAllText($pidFile, (ConvertTo-Json -InputObject @($records)), [Text.UTF8Encoding]::new($false))
# Retire only the recorded temporary 8001 API, never the original 8000 service.
$oldListener = Get-NetTCPConnection -LocalPort 8001 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($oldListener) {
    $tree = @(Get-OwnedProcessTree $records)
    $owned = $tree | Where-Object { $_.id -eq $oldListener.OwningProcess } | Select-Object -First 1
    $command = (Get-CimInstance Win32_Process -Filter "ProcessId=$($oldListener.OwningProcess)").CommandLine
    if ($owned -and $command.Contains('uvicorn app.main:app') -and $command.Contains($ProjectRoot)) {
        Stop-OwnedProcessTree @($owned)
    } else { Write-Warning 'Port 8001 is not verified as this preview; it was left untouched.' }
}
Write-Host 'Preview: http://127.0.0.1:9001/login'
Write-Host 'API: http://127.0.0.1:9002/docs'
Write-Host 'Existing 3000/8000 services and database data were preserved.'
