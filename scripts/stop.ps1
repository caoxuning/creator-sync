. "$PSScriptRoot/common.ps1"
$pidFile = Join-Path $ProjectRoot '.runtime/processes.json'
if (!(Test-Path -LiteralPath $pidFile)) { Write-Host 'No owned processes recorded.'; return }
$records = Get-Content -LiteralPath $pidFile -Raw | ConvertFrom-Json
Stop-OwnedProcessTree @($records)
Remove-Item -LiteralPath $pidFile
Write-Host 'Stopped only the recorded API/web processes. PostgreSQL data and container were preserved.'
