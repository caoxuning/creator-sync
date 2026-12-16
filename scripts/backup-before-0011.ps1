. "$PSScriptRoot/common.ps1"
Set-Location -LiteralPath $ProjectRoot
Read-LocalEnvironment
$name = 'pre-0011-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
$destination = Join-Path $ProjectRoot ".runtime/backups/$name"
$null = New-Item -ItemType Directory -Path $destination
$pg = Join-Path $ProjectRoot '.runtime/postgresql/pgsql/bin'
$env:PGPASSWORD = $env:POSTGRES_PASSWORD
try {
    & (Join-Path $pg 'pg_dump.exe') -h 127.0.0.1 -p $env:DB_PORT -U bcp -d bcp --schema=public -Fc -f (Join-Path $destination 'public.dump')
    if ($LASTEXITCODE -ne 0) { throw 'Public-schema database backup failed.' }
    & (Join-Path $pg 'pg_restore.exe') -l (Join-Path $destination 'public.dump') | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Backup catalog validation failed.' }
} finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
$media = if ($env:CATALOG_STORAGE_DIR) { $env:CATALOG_STORAGE_DIR } else { Join-Path $ProjectRoot 'apps/api/.private/catalog-media' }
if (Test-Path -LiteralPath $media) {
    $resolved = (Resolve-Path -LiteralPath $media).Path
    if (!$resolved.StartsWith($ProjectRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Media source is outside this project; database backup retained, media copy not started.' }
    Copy-Item -LiteralPath $resolved -Destination (Join-Path $destination 'catalog-media') -Recurse
    $sourceFiles = @(Get-ChildItem -LiteralPath $resolved -File -Recurse)
    $targetFiles = @(Get-ChildItem -LiteralPath (Join-Path $destination 'catalog-media') -File -Recurse)
    if ($sourceFiles.Count -ne $targetFiles.Count) { throw 'Media backup file count mismatch.' }
    $bytes = ($sourceFiles | Measure-Object Length -Sum).Sum
    if ($bytes -ne ($targetFiles | Measure-Object Length -Sum).Sum) { throw 'Media backup size mismatch.' }
    Write-Host "Media backup verified: $($targetFiles.Count) files, $bytes bytes."
}
Write-Host "Backup retained: $destination"
