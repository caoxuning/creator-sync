# Verification-only real PostgreSQL. This does not replace the planned Docker setup.
. "$PSScriptRoot/common.ps1"
Set-Location -LiteralPath $ProjectRoot
$bin = Join-Path $ProjectRoot '.runtime/postgresql/pgsql/bin'
if (!(Test-Path -LiteralPath (Join-Path $bin 'initdb.exe'))) { throw 'Verification PostgreSQL binaries are not available.' }
$data = Join-Path $ProjectRoot '.runtime/verification-pg-data'
$envPath = Join-Path $ProjectRoot '.env'
if (!(Test-Path -LiteralPath $envPath)) {
    $secret = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)).ToLowerInvariant()
    $port = Find-FreePort 5432
    $apiPort = Find-FreePort 8000
    $webPort = Find-FreePort 3000
    [IO.File]::WriteAllLines($envPath, @("POSTGRES_PASSWORD=$secret","DB_PORT=$port","API_PORT=$apiPort","WEB_PORT=$webPort","APP_ORIGINS=http://127.0.0.1:$webPort,http://localhost:$webPort",'COOKIE_SECURE=false','ENVIRONMENT=development'), [Text.UTF8Encoding]::new($false))
}
Read-LocalEnvironment
if (!(Test-Path -LiteralPath (Join-Path $data 'PG_VERSION'))) {
    $pwFile = Join-Path $ProjectRoot '.runtime/verification-pg.secret'
    [IO.File]::WriteAllText($pwFile, $env:POSTGRES_PASSWORD, [Text.UTF8Encoding]::new($false))
    try { Invoke-Checked { & (Join-Path $bin 'initdb.exe') -D $data -U postgres --encoding=UTF8 --locale=C --auth=scram-sha-256 "--pwfile=$pwFile" } }
    finally { Remove-Item -LiteralPath $pwFile -ErrorAction SilentlyContinue }
}
$check = & (Join-Path $bin 'pg_ctl.exe') -D $data status 2>$null
if ($LASTEXITCODE -ne 0) {
    Invoke-Checked { & (Join-Path $bin 'pg_ctl.exe') -D $data -l (Join-Path $ProjectRoot '.runtime/verification-pg.log') -o "-h 127.0.0.1 -p $env:DB_PORT" -w start }
}
$env:PGPASSWORD = $env:POSTGRES_PASSWORD
$exists = & (Join-Path $bin 'psql.exe') -h 127.0.0.1 -p $env:DB_PORT -U postgres -d postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname='bcp'"
if ($LASTEXITCODE -ne 0) { throw 'Verification database could not be queried.' }
if ($exists -ne '1') {
    # Password uses a generated hex alphabet, never user-controlled SQL text.
    Invoke-Checked { & (Join-Path $bin 'psql.exe') -h 127.0.0.1 -p $env:DB_PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE ROLE bcp LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$env:POSTGRES_PASSWORD'" }
    Invoke-Checked { & (Join-Path $bin 'createdb.exe') -h 127.0.0.1 -p $env:DB_PORT -U postgres -O bcp bcp }
}
$env:PGPASSWORD = $null
Write-Host "Real PostgreSQL verification runtime ready on local port $env:DB_PORT. Docker acceptance remains pending."
