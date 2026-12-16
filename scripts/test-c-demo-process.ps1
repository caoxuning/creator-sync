. "$PSScriptRoot/c-demo-process.ps1"
$original=$CRecord
$CRecord=Join-Path $ProjectRoot ('apps/web/.private/c-demo-test-'+[guid]::NewGuid().ToString('N')+'.json')
try {
    $me=Get-Process -Id $PID
    Save-CProcesses @(@{kind='api';id=$PID;started=$me.StartTime.ToUniversalTime().ToString('o')})
    $rejected=$false
    try{$null=@(Read-CProcesses)}catch{if($_.Exception.Message -like '*command identity mismatch*'){$rejected=$true}else{throw}}
    if(!$rejected){throw 'Unrelated process identity was not rejected.'}
    $null=Get-Process -Id $PID
    $env:C_DEMO_PRIVATE_PATH=$CRecord
    & "$PSScriptRoot/c-demo-private.ps1" -Check
    # Change only this disposable file's DACL, without requesting SACL privileges.
    & icacls.exe $CRecord /grant '*S-1-1-0:(R)' | Out-Null
    if($LASTEXITCODE -ne 0){throw 'Could not arrange disposable broad-ACL test.'}
    $rejected=$false
    try{& "$PSScriptRoot/c-demo-private.ps1" -Check}catch{$rejected=$true}
    if(!$rejected){throw 'Broad credential permissions were accepted.'}
    Write-Host 'PASS: unrelated process refused without termination; broad private ACL refused.'
} finally {
    if(Test-Path -LiteralPath $CRecord){Remove-Item -LiteralPath $CRecord}
    $CRecord=$original
}
