. "$PSScriptRoot/common.ps1"
$bin = Join-Path $ProjectRoot '.runtime/postgresql/pgsql/bin/pg_ctl.exe'
$data = Join-Path $ProjectRoot '.runtime/verification-pg-data'
if (!(Test-Path -LiteralPath $bin) -or !(Test-Path -LiteralPath (Join-Path $data 'PG_VERSION'))) {
    Write-Host 'No verification PostgreSQL instance found.'
    return
}
& $bin -D $data status 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { Invoke-Checked { & $bin -D $data -m fast -w stop } }
Write-Host 'Verification PostgreSQL stopped; its data directory was preserved.'
