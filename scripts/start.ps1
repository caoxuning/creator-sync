param([switch]$VerificationDatabase)
. "$PSScriptRoot/common.ps1"
Set-Location -LiteralPath $ProjectRoot
Read-LocalEnvironment
if ($VerificationDatabase) {
    & "$PSScriptRoot/verify-local-postgres.ps1"
    Read-LocalEnvironment
} else {
    $docker = Find-Docker
    $compose = Join-Path $ProjectRoot 'infra/compose.yaml'
    Invoke-Checked { & $docker compose --env-file (Join-Path $ProjectRoot '.env') -f $compose up -d --wait db }
}
$runtime = Join-Path $ProjectRoot '.runtime'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$pidFile = Join-Path $runtime 'processes.json'
if (Test-Path -LiteralPath $pidFile) {
    $old = Get-Content -LiteralPath $pidFile -Raw | ConvertFrom-Json
    foreach ($item in @($old)) {
        $process = Get-Process -Id $item.id -ErrorAction SilentlyContinue
        if (Test-ProcessIdentity $process $item) {
            throw 'A project process is already running. Use scripts/stop.ps1 before starting another copy.'
        }
    }
}
$apiPort = Find-FreePort ([int]$env:API_PORT)
$webPort = Find-FreePort ([int]$env:WEB_PORT)
$env:APP_ORIGINS = "http://127.0.0.1:$webPort,http://localhost:$webPort"
$env:API_BASE_URL = "http://127.0.0.1:$apiPort"
$python = Join-Path $ProjectRoot '.venv/Scripts/python.exe'
$next = Join-Path $ProjectRoot 'node_modules/next/dist/bin/next'
if (!(Test-Path -LiteralPath $python) -or !(Test-Path -LiteralPath $next)) { throw 'Dependencies missing. Run scripts/setup.ps1.' }
$apiDir = Join-Path $ProjectRoot 'apps/api'
$webDir = Join-Path $ProjectRoot 'apps/web'
Push-Location -LiteralPath $apiDir
try { Invoke-Checked { & $python -m alembic upgrade head } } finally { Pop-Location }
$api = Start-Process -FilePath $python -ArgumentList @('-m','uvicorn','app.main:app','--app-dir',"`"$apiDir`"",'--host','127.0.0.1','--port',"$apiPort",'--no-access-log') -WorkingDirectory $ProjectRoot -RedirectStandardOutput (Join-Path $runtime 'api.out.log') -RedirectStandardError (Join-Path $runtime 'api.err.log') -WindowStyle Hidden -PassThru
$web = Start-Process -FilePath (Get-Command node).Source -ArgumentList @("`"$next`"",'dev',"`"$webDir`"",'--hostname','127.0.0.1','--port',"$webPort") -WorkingDirectory $ProjectRoot -RedirectStandardOutput (Join-Path $runtime 'web.out.log') -RedirectStandardError (Join-Path $runtime 'web.err.log') -WindowStyle Hidden -PassThru
$records = @($api,$web) | ForEach-Object { @{id=$_.Id;started=$_.StartTime.ToUniversalTime().ToString('o')} }
[IO.File]::WriteAllText($pidFile, (ConvertTo-Json -InputObject @($records)), [Text.UTF8Encoding]::new($false))
$ready = $false
for ($i=0; $i -lt 60; $i++) {
    try {
        $r = Invoke-WebRequest "http://127.0.0.1:$apiPort/health/ready" -TimeoutSec 2
        $w = Invoke-WebRequest "http://127.0.0.1:$webPort/login" -TimeoutSec 4
        if ($r.StatusCode -eq 200 -and $w.StatusCode -eq 200) { $ready=$true; break }
    } catch { Start-Sleep -Seconds 2 }
}
if (!$ready) { throw 'Startup did not become ready; inspect .runtime logs and use stop.ps1 to stop owned processes.' }
$records = @(Get-OwnedProcessTree @($records))
[IO.File]::WriteAllText($pidFile, (ConvertTo-Json -InputObject @($records)), [Text.UTF8Encoding]::new($false))
Write-Host "Preview: http://127.0.0.1:$webPort/login"
Write-Host "API documentation: http://127.0.0.1:$apiPort/docs"
