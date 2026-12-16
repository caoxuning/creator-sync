$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
function Assert($condition, $message) { if (-not $condition) { throw $message } }
Assert (Test-Path "$root/infra/full-stack.compose.yaml") 'Missing isolated compose stack'
. "$PSScriptRoot/infra-common.ps1"
Assert ([bool](Get-Command Invoke-BNative -ErrorAction SilentlyContinue)) 'Native stdout/stderr must be separated'
$streams = Invoke-BNative (Get-Command pwsh).Source @('-NoLogo','-NoProfile','-NonInteractive','-Command','[Console]::Error.WriteLine("progress"); [Console]::Out.WriteLine("0")')
Assert ($streams.exitCode -eq 0 -and $streams.stdout.Trim() -eq '0' -and $streams.stderr.Trim() -eq 'progress') 'Progress must not corrupt machine-readable stdout'
foreach ($name in @('brand-content-platform', '../bcp-full-stack', 'bcp-full-stack;bad', 'bcp-full-stack-UPPER')) {
    $rejected = $false
    try { Assert-BProject $name } catch { $rejected = $true }
    Assert $rejected "Unsafe project accepted: $name"
}
Assert-BProject 'bcp-full-stack'
Assert-BProject 'bcp-full-stack-test-123'
Assert ([bool](Get-Command Get-BPortCandidates -ErrorAction SilentlyContinue)) 'Missing bounded port candidate helper'
$candidates = @(Get-BPortCandidates 9000)
Assert ($candidates.Count -eq 1000 -and ($candidates | Measure-Object -Minimum).Minimum -eq 9000 -and ($candidates | Measure-Object -Maximum).Maximum -eq 9999) '9000 edge escapes 9xxx range'
Assert (@(Get-BPortCandidates 9999)[0] -eq 9999) 'Preferred port not tried first'
$savedSecret = $env:POSTGRES_PASSWORD
try {
    $env:POSTGRES_PASSWORD='test-known-secret'
    $safe = Protect-BDiagnostic 'known test-known-secret redis://:url-secret@redis:6379/0 postgresql+psycopg://bcp:db-secret@db/bcp REDIS_PASSWORD=other-secret'
    Assert ($safe -notmatch 'test-known-secret|url-secret|db-secret|other-secret') 'Docker diagnostic leaked credentials'
} finally { $env:POSTGRES_PASSWORD=$savedSecret }
$privatePath = Join-Path ([IO.Path]::GetTempPath()) ('b-infra-contract-' + [Guid]::NewGuid().ToString('N'))
try {
    Write-BPrivate $privatePath 'test-only-not-a-real-password'
    Assert ((Get-Content -LiteralPath $privatePath -Raw) -eq 'test-only-not-a-real-password') 'Private file write failed'
    $rejected = $false
    try { Write-BPrivate $privatePath 'overwritten' } catch { $rejected = $true }
    Assert $rejected 'Private env overwrite accepted'
    Assert ((Get-Content -LiteralPath $privatePath -Raw) -eq 'test-only-not-a-real-password') 'Private content overwritten'
} finally { if (Test-Path -LiteralPath $privatePath) { Remove-Item -LiteralPath $privatePath } }
foreach ($port in @(8999,10000)) {
    $rejected = $false
    try { Find-BPort $port @() } catch { $rejected = $true }
    Assert $rejected 'Non-9xxx port accepted'
}
$occupiedPort = Find-BPort 9041 @()
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $occupiedPort)
try {
    $listener.Start()
    $port = Find-BPort $occupiedPort @()
    Assert ($port -ge 9000 -and $port -le 9999 -and $port -notin @(9001,9002,$occupiedPort)) 'Occupied/protected port selected'
} finally { $listener.Stop() }
foreach ($file in @('scripts/start-full-stack.ps1','scripts/stop-full-stack.ps1','scripts/verify-full-stack.ps1','tests/infra-common.ps1')) {
    $parseErrors = $null
    [void][Management.Automation.Language.Parser]::ParseFile("$root/$file", [ref]$null, [ref]$parseErrors)
    Assert ($parseErrors.Count -eq 0) "PowerShell parse failure: $file"
}
$ignore = Get-Content "$root/.dockerignore" -Raw
$lock = Get-Content "$root/package-lock.json" -Raw | ConvertFrom-Json -AsHashtable
foreach ($package in $lock.packages.Values) {
    if ($package.ContainsKey('resolved') -and $package.resolved -match '^https?://') {
        Assert (([Uri]$package.resolved).Host -eq 'registry.npmjs.org') 'Locked npm downloads must use the official registry'
    }
}
Assert ($ignore.StartsWith('**')) 'Build context must default deny'
Assert ($ignore -notmatch '!.*(\.env|\.private|docs|\.runtime)') 'Private build context allowlist'
foreach ($file in @('api','web')) {
    $dockerfile = Get-Content "$root/infra/$file.Dockerfile" -Raw
    Assert ($dockerfile -notmatch '(?m)^COPY\s+\.\s') 'Broad private Docker COPY'
    Assert ($dockerfile -match '(?m)^USER (10001|node)') 'Runtime must be nonroot'
}
Assert ((Get-Content "$root/infra/api.Dockerfile" -Raw) -match '(?m)^WORKDIR /app/apps/api\s*$') 'API image must preserve repository depth used by Settings private path validation'
$compose = Get-Content "$root/infra/full-stack.compose.yaml" -Raw
Assert ((Get-Content "$root/infra/web.Dockerfile" -Raw) -notmatch 'node:22') 'Web must use Node 24 baseline'
Assert ($compose -match 'celery, --quiet') 'Celery startup must suppress private banners'
Assert ($compose -notmatch 'container_name:|external:|5432:5432|6379:6379') 'Historical or public database coupling'
Assert ($compose -match 'internal: true') 'Missing private dependency network'
Assert ($compose -match 'service_completed_successfully') 'Migration must gate API'
$verifier = Get-Content "$root/scripts/verify-full-stack.ps1" -Raw
Assert ($verifier -match 'BCP_FOUNDATION_WEB_URL' -and $verifier -match 'full-stack-foundation.spec.ts') 'Missing real browser acceptance orchestration'
Assert ($verifier -match '\$env:BCP_FOUNDATION_PROJECT\s*=\s*\$project' -and $verifier -match '\$env:BCP_FOUNDATION_PROJECT\s*=\s*\$savedFoundationProject') 'Browser target requires explicit isolated project and environment restoration'
$docker = try { Find-BDocker } catch { $null }
if ($docker) {
    $keys = @('BCP_PROJECT','BCP_OWNER','WEB_PORT','API_PORT','POSTGRES_PASSWORD','POSTGRES_ADMIN_PASSWORD','REDIS_PASSWORD')
    $saved = @{}
    try {
        foreach ($key in $keys) { $saved[$key] = [Environment]::GetEnvironmentVariable($key) }
        $env:BCP_PROJECT='bcp-full-stack-contract'; $env:BCP_OWNER='contract-only'
        $env:WEB_PORT='9041'; $env:API_PORT='9042'
        $env:POSTGRES_PASSWORD='contract-only'; $env:POSTGRES_ADMIN_PASSWORD='contract-admin-only'; $env:REDIS_PASSWORD='contract-only'
        # No daemon required. Disable root .env discovery explicitly.
        & $docker compose --env-file "$root/infra/full-stack.env.example" -f "$root/infra/full-stack.compose.yaml" config --quiet
        Assert ($LASTEXITCODE -eq 0) 'Compose quiet config failed'
        $configText = & $docker compose --env-file "$root/infra/full-stack.env.example" -f "$root/infra/full-stack.compose.yaml" config --format json 2>$null
        Assert ($LASTEXITCODE -eq 0) 'Compose config failed'
        $config = $configText | ConvertFrom-Json
        Assert (@($config.services.PSObject.Properties).Count -eq 7) 'Unexpected service set'
        foreach ($service in @('db','redis','migrate','worker','beat')) {
            Assert (-not ($config.services.$service.PSObject.Properties.Name -contains 'ports')) "Private service exposes host ports: $service"
        }
        Assert $config.networks.private.internal 'Dependency network not internal'
        Assert ($config.services.api.environment.WORKER_ENABLED -eq 'true') 'Worker opt-in missing'
        Assert ($config.services.web.environment.NODE_ENV -eq 'production') 'Web not production'
        Assert ($config.services.migrate.command -join ' ' -eq 'alembic upgrade head') 'Migration is not head'
        Assert ($config.services.api.environment.CATALOG_STORAGE_DIR -eq '/data/catalog-media') 'Wrong private media root'
        Assert ($config.services.db.environment.POSTGRES_USER -eq 'postgres' -and $config.services.db.environment.POSTGRES_DB -eq 'postgres') 'Application must not be initialized as the PostgreSQL superuser'
        $initializer = Get-Content "$root/infra/init-full-stack-db.sh" -Raw
        Assert ($initializer -match 'NOSUPERUSER NOCREATEDB NOCREATEROLE' -and $initializer -match 'BCP_DATABASE_PASSWORD') 'Limited application role initialization missing'
        Assert ($config.services.redis.command -join ' ' -match '--appendonly yes --requirepass') 'Redis persistence/password missing'
        Assert ($config.services.worker.command -join ' ' -match 'app.worker:celery_app.*--queues=bcp.maintenance') 'Worker contract mismatch'
        Assert ($config.services.api.depends_on.migrate.condition -eq 'service_completed_successfully') 'API not gated by migration'
        foreach ($service in @('api','worker','beat','db','redis','web')) {
            Assert ($config.services.$service.restart -eq 'unless-stopped') "Missing service recovery policy: $service"
        }
        Assert ($config.services.migrate.restart -eq 'no') 'Migration must remain one-shot'
        foreach ($service in @('api','worker')) {
            $volumes = @($config.services.$service.volumes)
            Assert ($volumes.Count -eq 1 -and $volumes[0].source -eq 'media') 'Application shares more than private media'
        }
        Write-Output 'Compose config and isolated-service contracts passed (no daemon needed).'
    } finally { foreach ($key in $keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key]) } }
} else { Write-Output 'Compose config contract not run: Docker CLI unavailable.' }
Write-Output 'B infra static contracts passed'
