param([Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]{1,50}$')][string]$Label)
. "$PSScriptRoot/common.ps1"
Set-Location -LiteralPath $ProjectRoot
Read-LocalEnvironment
$destination = Join-Path $ProjectRoot ('.runtime/backups/' + $Label + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
$null = New-Item -ItemType Directory -Path $destination
$pg = Join-Path $ProjectRoot '.runtime/postgresql/pgsql/bin'
$env:PGPASSWORD = $env:POSTGRES_PASSWORD
try {
    & (Join-Path $pg 'pg_dump.exe') -h 127.0.0.1 -p $env:DB_PORT -U bcp -d bcp --schema=public -Fc -f (Join-Path $destination 'public.dump')
    if ($LASTEXITCODE -ne 0) { throw 'Public-schema backup failed.' }
    & (Join-Path $pg 'pg_restore.exe') -l (Join-Path $destination 'public.dump') | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Backup catalog validation failed.' }
} finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
$media = if ($env:CATALOG_STORAGE_DIR) { $env:CATALOG_STORAGE_DIR } else { Join-Path $ProjectRoot 'apps/api/.private/catalog-media' }
if (Test-Path -LiteralPath $media) {
    $resolved = (Resolve-Path -LiteralPath $media).Path
    if (!$resolved.StartsWith($ProjectRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Media source is outside this project; database backup retained.' }
    $sourceFiles = @(Get-ChildItem -LiteralPath $resolved -File -Recurse)
    if (@(Get-ChildItem -LiteralPath $resolved -Recurse -Attributes ReparsePoint).Count) { throw 'Media tree contains a link; database backup retained.' }
    $copy = Join-Path $destination 'catalog-media'
    Copy-Item -LiteralPath $resolved -Destination $copy -Recurse
    $targetFiles = @(Get-ChildItem -LiteralPath $copy -File -Recurse)
    if ($sourceFiles.Count -ne $targetFiles.Count) { throw 'Media backup file count mismatch.' }
    foreach ($file in $sourceFiles) {
        $target = Join-Path $copy ([IO.Path]::GetRelativePath($resolved,$file.FullName))
        if ((Get-FileHash -LiteralPath $file.FullName).Hash -ne (Get-FileHash -LiteralPath $target).Hash) { throw 'Media backup checksum mismatch.' }
    }
    Write-Host "Media backup checksum verified: $($targetFiles.Count) files, $(($sourceFiles | Measure-Object Length -Sum).Sum) bytes."
}
Write-Host "Backup retained: $destination"
