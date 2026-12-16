param([switch]$ApiOnly)
. "$PSScriptRoot/c-demo-process.ps1"
$lease=Enter-CLifecycle
try {
Set-Location -LiteralPath $ProjectRoot
$records=@(Read-CProcesses)
if ($records.Count) { throw 'Recorded C services are running. Stop them with stop-c-demo.ps1 before resuming.' }
foreach($port in $(if($ApiOnly){@(9052)}else{@(9051,9052)})) {
    if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw "Port $port is occupied; no service was stopped."}
}
if(!$env:C_DEMO_ENV_FILE){Read-LocalEnvironment}
$python=Join-Path $ProjectRoot '.venv/Scripts/python.exe'
$next=Join-Path $ProjectRoot 'node_modules/next/dist/bin/next'
if(!(Test-Path -LiteralPath $python) -or !(Test-Path -LiteralPath $next)){throw 'Project Python/Node dependencies are required. Nothing was installed.'}
$private=Join-Path $ProjectRoot 'apps/web/.private'
if(!(Test-Path -LiteralPath $private)){New-Item -ItemType Directory -Path $private | Out-Null}
if((Get-Item -LiteralPath $private -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Private reparse directory refused.'}
$runtime=Join-Path $ProjectRoot '.runtime'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$env:API_BASE_URL='http://127.0.0.1:9052'
$env:BCP_C_DEMO='1'
$env:BCP_ISOLATED_PREVIEW='0'
$env:NODE_ENV='development'
try {
    $api=Start-Process -FilePath $python -ArgumentList @("`"$(Join-Path $ProjectRoot 'scripts/c-demo-api.py')`"") -WorkingDirectory $ProjectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtime 'c-demo-api.out.log') -RedirectStandardError (Join-Path $runtime 'c-demo-api.err.log') -PassThru
    $records+=@{kind='api';id=$api.Id;started=$api.StartTime.ToUniversalTime().ToString('o')}
    Save-CProcesses $records
    $ready=$false
    for($i=0;$i -lt 60;$i++) {
        if($api.HasExited){throw 'C API exited; inspect sanitized c-demo-api.err.log. Fixtures were retained.'}
        try{$res=Invoke-WebRequest 'http://127.0.0.1:9052/health/ready' -TimeoutSec 2;if($res.StatusCode -eq 200){$ready=$true;break}}catch{Start-Sleep -Seconds 1}
    }
    if(!$ready){throw 'C API readiness timed out.'}
    if(!$ApiOnly){
        $web=Start-Process -FilePath (Get-Command node).Source -ArgumentList @("`"$next`"",'dev',"`"$(Join-Path $ProjectRoot 'apps/web')`"",'--hostname','127.0.0.1','--port','9051') -WorkingDirectory $ProjectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtime 'c-demo-web.out.log') -RedirectStandardError (Join-Path $runtime 'c-demo-web.err.log') -PassThru
        $records+=@{kind='web';id=$web.Id;started=$web.StartTime.ToUniversalTime().ToString('o')}
        Save-CProcesses $records
        $ready=$false
        for($i=0;$i -lt 60;$i++) {
            if($web.HasExited){throw 'C frontend exited. No existing services were stopped.'}
            try{$res=Invoke-WebRequest 'http://localhost:9051/dev/c-accounts' -TimeoutSec 5;if($res.StatusCode -eq 200){$ready=$true;break}}catch{Start-Sleep -Seconds 1}
        }
        if(!$ready){throw 'C selector readiness timed out.'}
        Write-Host 'C selector: http://localhost:9051/dev/c-accounts'
    }
    Write-Host 'C isolated API: http://127.0.0.1:9052/docs'
} catch {
    Write-Warning 'C process records and fixtures retained. Use stop-c-demo.ps1 for identity-checked cleanup.'
    throw
}
} finally { Exit-CLifecycle $lease }
