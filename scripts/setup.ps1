param([string]$Python = '')
. "$PSScriptRoot/common.ps1"
Set-Location -LiteralPath $ProjectRoot
if ($PSVersionTable.PSVersion.Major -lt 7) { throw 'PowerShell 7 is required.' }
$runtime = Join-Path $ProjectRoot '.runtime'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$envPath = Join-Path $ProjectRoot '.env'
if (!(Test-Path -LiteralPath $envPath)) {
    $secret = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)).ToLowerInvariant()
    $dbPort = Find-FreePort 5432
    $apiPort = Find-FreePort 8000
    $webPort = Find-FreePort 3000
    $lines = @("POSTGRES_PASSWORD=$secret", "DB_PORT=$dbPort", "API_PORT=$apiPort", "WEB_PORT=$webPort", "APP_ORIGINS=http://127.0.0.1:$webPort,http://localhost:$webPort", 'COOKIE_SECURE=false', 'ENVIRONMENT=development')
    [IO.File]::WriteAllLines($envPath, $lines, [Text.UTF8Encoding]::new($false))
}
Read-LocalEnvironment
if (!$Python) {
    $candidate = Join-Path $env:LOCALAPPDATA 'Programs/Python/Python312/python.exe'
    if (Test-Path -LiteralPath $candidate) { $Python = $candidate }
    else { throw 'Python 3.12 not found. Pass -Python with the actual interpreter path.' }
}
Invoke-Checked { & $Python -c "import sys; assert sys.version_info[:2] == (3,12), 'Python 3.12 required'" }
$venv = Join-Path $ProjectRoot '.venv/Scripts/python.exe'
if (!(Test-Path -LiteralPath $venv)) { Invoke-Checked { & $Python -m venv (Join-Path $ProjectRoot '.venv') } }
Invoke-Checked { & $venv -m pip install --upgrade pip==26.2.2 }
Invoke-Checked { & $venv -m pip install -r (Join-Path $ProjectRoot 'apps/api/requirements.lock') }
if (Test-Path -LiteralPath (Join-Path $ProjectRoot 'package-lock.json')) { Invoke-Checked { npm ci } }
else { Invoke-Checked { npm install } }
$docker = Find-Docker
Invoke-Checked { & $docker info --format '{{.ServerVersion}}' }
Invoke-Checked { & $docker compose --env-file $envPath -f (Join-Path $ProjectRoot 'infra/compose.yaml') up -d --wait db }
Push-Location (Join-Path $ProjectRoot 'apps/api')
try { Invoke-Checked { & $venv -m alembic upgrade head } } finally { Pop-Location }
Write-Host 'Setup complete. Run scripts/start.ps1. No demo accounts or fixed passwords were created.'
