. "$PSScriptRoot/c-demo-process.ps1"
$lease=Enter-CLifecycle
try {
$records=@(Read-CProcesses)
if($records.Count){Stop-OwnedProcessTree $records}
Save-CProcesses @()
# Termination cannot run Python finally. Remove only the fixed, protected lock after all owned roots stopped.
$lock=Join-Path $ProjectRoot 'apps/web/.private/c-accounts.lock'
if(Test-Path -LiteralPath $lock){
    if(Get-NetTCPConnection -LocalPort 9052 -State Listen -ErrorAction SilentlyContinue){throw 'API port still occupied; lock retained.'}
    $env:C_DEMO_PRIVATE_PATH=$lock
    & "$PSScriptRoot/c-demo-private.ps1" -Check
    Remove-Item -LiteralPath $lock
}
Write-Host 'C services stopped. Isolated schema, credentials and all demonstration data retained.'
} finally { Exit-CLifecycle $lease }
