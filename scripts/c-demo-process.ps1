. "$PSScriptRoot/common.ps1"
$CRecord=Join-Path $ProjectRoot 'apps/web/.private/c-demo-processes.json'
function Enter-CLifecycle {
    $directory=Split-Path $CRecord
    if(!(Test-Path -LiteralPath $directory)){New-Item -ItemType Directory -Path $directory | Out-Null}
    if((Get-Item -LiteralPath $directory -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Private reparse directory refused.'}
    $path=Join-Path $directory 'c-demo-lifecycle.lock'
    # Exclusive creation serializes start/stop. A crashed launcher deliberately requires inspection.
    $handle=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::ReadWrite,[IO.FileShare]::Read)
    try{
        $env:C_DEMO_PRIVATE_PATH=$path
        & "$PSScriptRoot/c-demo-private.ps1"
        return @{handle=$handle;path=$path}
    }catch{$handle.Dispose();throw}
}
function Exit-CLifecycle($Lease) {
    $Lease.handle.Dispose()
    $env:C_DEMO_PRIVATE_PATH=$Lease.path
    & "$PSScriptRoot/c-demo-private.ps1" -Check
    Remove-Item -LiteralPath $Lease.path
}
function Read-CProcesses {
    if (!(Test-Path -LiteralPath $CRecord)) { return }
    $env:C_DEMO_PRIVATE_PATH=$CRecord
    & "$PSScriptRoot/c-demo-private.ps1" -Check
    $data=Get-Content -LiteralPath $CRecord -Raw | ConvertFrom-Json
    if (($data.PSObject.Properties.Name | Sort-Object) -join ',' -ne 'processes,version' -or $data.version -ne 1) { throw 'Invalid C process record.' }
    foreach($r in $data.processes) {
        if($r.kind -notin @('api','web') -or $r.id -isnot [long] -and $r.id -isnot [int] -or $r.id -le 0) { throw 'Invalid C process identity.' }
        $p=Get-Process -Id $r.id -ErrorAction SilentlyContinue
        if (!$p) { continue }
        if (!(Test-ProcessIdentity $p $r)) { throw 'C process ID was reused; nothing was stopped.' }
        $cmd=(Get-CimInstance Win32_Process -Filter "ProcessId=$($r.id)").CommandLine
        $needle=if($r.kind -eq 'api'){Join-Path $ProjectRoot 'scripts/c-demo-api.py'}else{Join-Path $ProjectRoot 'node_modules/next/dist/bin/next'}
        if (!$cmd -or !$cmd.Contains($needle) -or ($r.kind -eq 'web' -and (!$cmd.Contains('9051') -or !$cmd.Contains((Join-Path $ProjectRoot 'apps/web'))))) { throw 'C process command identity mismatch.' }
        $r
    }
}
function Save-CProcesses([object[]]$Records) {
    $temp=Join-Path (Split-Path $CRecord) ('c-processes.'+[guid]::NewGuid().ToString('N')+'.tmp')
    try {
        New-Item -ItemType File -Path $temp | Out-Null
        $env:C_DEMO_PRIVATE_PATH=$temp
        & "$PSScriptRoot/c-demo-private.ps1"
        [IO.File]::WriteAllText($temp,(@{version=1;processes=@($Records)} | ConvertTo-Json -Depth 5))
        if(Test-Path -LiteralPath $CRecord){$null=@(Read-CProcesses)}
        [IO.File]::Move($temp,$CRecord,$true)
    } finally { if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp} }
}
