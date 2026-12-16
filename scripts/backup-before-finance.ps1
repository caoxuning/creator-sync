param([ValidatePattern('^[0-9]{4}$')][string]$Revision = '0019')
. "$PSScriptRoot/common.ps1"
Set-Location -LiteralPath $ProjectRoot
Read-LocalEnvironment
$destination = Join-Path $ProjectRoot (".runtime/backups/pre-$Revision-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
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
    $source = (Resolve-Path -LiteralPath $media).Path
    if (!$source.StartsWith($ProjectRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Media source is outside the project.' }
    $target = Join-Path $destination 'catalog-media'
    Copy-Item -LiteralPath $source -Destination $target -Recurse
    $files = @(Get-ChildItem -LiteralPath $source -File -Recurse)
    $copies = @(Get-ChildItem -LiteralPath $target -File -Recurse)
    if ($files.Count -ne $copies.Count) { throw 'Media backup count mismatch.' }
    foreach ($file in $files) {
        $copy = Join-Path $target ([IO.Path]::GetRelativePath($source, $file.FullName))
        if ((Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $copy -Algorithm SHA256).Hash) { throw 'Media backup hash mismatch.' }
    }
    Write-Output "Media backup verified: $($files.Count) files, $(($files | Measure-Object Length -Sum).Sum) bytes."
}
Write-Output "Backup retained: $destination"
