. "$PSScriptRoot/common.ps1"
Set-Location -LiteralPath $ProjectRoot
$records = @(Get-Content -LiteralPath (Join-Path $ProjectRoot '.runtime/processes.json') -Raw | ConvertFrom-Json)
$listener = Get-NetTCPConnection -LocalPort 9002 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
    $owned = @(Get-OwnedProcessTree $records | Where-Object { $_.id -eq $listener.OwningProcess })
    $command = (Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)").CommandLine
    if ($owned.Count -ne 1 -or !$command.Contains('uvicorn') -or !$command.Contains($ProjectRoot)) { throw '9002 is not a verified project API; nothing was stopped.' }
    Stop-OwnedProcessTree $owned
}
Read-LocalEnvironment
$env:APP_ORIGINS = 'http://127.0.0.1:9001,http://localhost:9001'
$python = Join-Path $ProjectRoot '.venv/Scripts/python.exe'
$apiDir = Join-Path $ProjectRoot 'apps/api'
$p = Start-Process -FilePath $python -ArgumentList @('-m','uvicorn','app.main:app','--app-dir',"`"$apiDir`"",'--host','127.0.0.1','--port','9002','--no-access-log','--reload','--reload-dir',"`"$apiDir/app`"") -WorkingDirectory $ProjectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $ProjectRoot '.runtime/role-api-9002.out.log') -RedirectStandardError (Join-Path $ProjectRoot '.runtime/role-api-9002.err.log') -PassThru
$new = @{id=$p.Id;started=$p.StartTime.ToUniversalTime().ToString('o')}
$records += $new
$pidFile = Join-Path $ProjectRoot '.runtime/processes.json'
[IO.File]::WriteAllText($pidFile,(ConvertTo-Json -InputObject @($records)),[Text.UTF8Encoding]::new($false))
$ready = $false
for ($i=0; $i -lt 25; $i++) {
    try {
        $response = Invoke-WebRequest 'http://127.0.0.1:9002/health/ready' -TimeoutSec 2
        if ($response.StatusCode -eq 200) { $ready = $true; break }
    } catch { Start-Sleep -Seconds 1 }
}
if (!$ready) { throw '9002 did not become ready; inspect .runtime/role-api-9002.err.log.' }
$records += @(Get-OwnedProcessTree @($new))
[IO.File]::WriteAllText($pidFile,(ConvertTo-Json -InputObject @($records | Sort-Object id -Unique)),[Text.UTF8Encoding]::new($false))
Write-Host '9002 restarted with project-only reload. 9001, 3000, 8000 and the database were not stopped.'
