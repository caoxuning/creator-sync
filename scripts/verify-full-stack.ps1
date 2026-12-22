[CmdletBinding()]
param([switch]$KeepRunning, [switch]$SkipColdBuild, [switch]$SkipPull)
. "$PSScriptRoot/../tests/infra-common.ps1"
$project = 'bcp-full-stack-verify-' + [Guid]::NewGuid().ToString('N').Substring(0,12)
$recordPath = "$script:BRoot/.runtime/$project.json"
$resultPath = "$script:BRoot/.runtime/$project.result.json"
$passed = $false
$apiWorkerVerified = $false
$browserVerified = $false
$diagnosticPath = $null
$permissionBlocked = $false
$stage = 'start'
try {
    $started = & "$PSScriptRoot/start-full-stack.ps1" -ProjectName $project -Verification -ColdBuild:(-not $SkipColdBuild) -SkipPull:$SkipPull
    $record = Read-BRecord $recordPath
    $base = $started.webUrl
    $headers = @{ Origin=$base }
    function Request-B([string]$Method, [string]$Path, $Body = $null) {
        $argsList = @{ Method=$Method; Uri="$base/api/v1$Path"; Headers=$headers; WebSession=$script:BSession; TimeoutSec=30 }
        if ($null -ne $Body) { $argsList.Body = $Body | ConvertTo-Json -Compress; $argsList.ContentType='application/json' }
        Invoke-RestMethod @argsList
    }
    $stage = 'register-workspace'
    $script:BSession = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
    $user = Request-B POST '/auth/register' @{email="b-$([Guid]::NewGuid().ToString('N'))@example.com";name='B clean verification';password=(New-BSecret)}
    $workspace = Request-B POST '/workspaces' @{name='B isolated verification';kind='client'}
    $catalog = "/workspaces/$($workspace.id)/catalog"
    $brand = Request-B POST "$catalog/brands" @{name='B smoke brand'}
    $stage = 'upload-metadata-bytes'
    # Generate pixels in-container; no developer asset enters the test.
    $imageCode = "from PIL import Image; from io import BytesIO; import base64; b=BytesIO(); Image.new('RGB',(8,8),(10,180,90)).save(b,format='PNG'); print(base64.b64encode(b.getvalue()).decode())"
    $image = Invoke-BCompose $record @('exec','-T','api','python','-c',$imageCode)
    $imagePath = "$script:BRoot/.runtime/$project.png"
    Write-BPrivate $imagePath ''
    [IO.File]::WriteAllBytes($imagePath, [Convert]::FromBase64String($image.Trim()))
    $media = Invoke-RestMethod -Method Post -Uri "$base/api/v1$catalog/media" -Headers $headers -WebSession $script:BSession -Form @{brand_id=$brand.id;file=(Get-Item -LiteralPath $imagePath)} -TimeoutSec 30
    $metadata = Request-B GET "$catalog/media?brand_id=$($brand.id)"
    if ($media.width -ne 8 -or $media.height -ne 8 -or $media.mime_type -ne 'image/png' -or $media.id -notin $metadata.items.id) { throw 'Metadata mismatch.' }
    $content = Invoke-WebRequest "$base/api/v1$catalog/media/$($media.id)/content" -WebSession $script:BSession -TimeoutSec 30
    if ($content.RawContentLength -le 0 -or $content.Headers.'Content-Type' -notmatch 'image/png') { throw 'Media bytes missing.' }
    $stage = 'durable-outbox-while-worker-offline'
    [void](Invoke-BCompose $record @('stop','worker','beat'))
    [void](Request-B DELETE "$catalog/media/$($media.id)")
    $probe = @'
import json
from pathlib import Path
from sqlalchemy import select, func
from app.config import Settings
from app.db import Database
from app.models import MediaCleanup
s=Settings(); d=Database(s.database_url)
with d.sessions() as db:
 print(json.dumps({'pending':db.scalar(select(func.count()).select_from(MediaCleanup)), 'files':sum(p.is_file() and p.suffix in {'.png','.jpg','.webp'} for p in s.catalog_storage_dir.iterdir())}))
'@
    $pending = Invoke-BCompose $record @('exec','-T','api','python','-c',$probe) | ConvertFrom-Json
    if ($pending.pending -ne 1 -or $pending.files -ne 1) { throw 'Persistent queued cleanup not demonstrated.' }
    $deleted = Invoke-WebRequest "$base/api/v1$catalog/media/$($media.id)/content" -WebSession $script:BSession -SkipHttpErrorCheck
    if ($deleted.StatusCode -ne 404) { throw 'Logical deletion failed.' }
    $stage = 'worker-retry'
    [void](Invoke-BCompose $record @('exec','-T','--user','0','api','chmod','0555','/data/catalog-media'))
    $permissionBlocked = $true
    [void](Invoke-BCompose $record @('up','-d','--wait','worker','beat'))
    $task = Invoke-BCompose $record @('exec','-T','api','python','-m','app.worker_cli','cleanup') | ConvertFrom-Json
    if ($task.task_id -notmatch '^[a-f0-9-]{36}$') { throw 'Worker enqueue did not return a task ID.' }
    $retryDeadline = [DateTime]::UtcNow.AddSeconds(12)
    do {
        $retry = Invoke-BCompose $record @('exec','-T','api','python','-m','app.worker_cli','status',$task.task_id) | ConvertFrom-Json
        if ($retry.state -eq 'RETRY') { break }
        Start-Sleep -Milliseconds 400
    } while ([DateTime]::UtcNow -lt $retryDeadline)
    if ($retry.state -ne 'RETRY') { throw 'Bounded safe retry was not observed.' }
    [void](Invoke-BCompose $record @('exec','-T','--user','0','api','chmod','0755','/data/catalog-media'))
    $permissionBlocked = $false
    $stage = 'worker-recovery'
    $status = Invoke-BCompose $record @('exec','-T','api','python','-m','app.worker_cli','status',$task.task_id,'--wait','60') | ConvertFrom-Json
    if ($status.state -ne 'SUCCESS') { throw 'Independent worker task did not succeed.' }
    $deadline = [DateTime]::UtcNow.AddSeconds(90)
    do {
        $remaining = Invoke-BCompose $record @('exec','-T','api','python','-c',$probe) | ConvertFrom-Json
        if ($remaining.pending -eq 0 -and $remaining.files -eq 0) { break }
        Start-Sleep -Seconds 2
    } while ([DateTime]::UtcNow -lt $deadline)
    if ($remaining.pending -ne 0 -or $remaining.files -ne 0) { throw 'Worker did not discharge persistent cleanup.' }
    $stage = 'restart-persistent-session'
    $persistedMedia = Invoke-RestMethod -Method Post -Uri "$base/api/v1$catalog/media" -Headers $headers -WebSession $script:BSession -Form @{brand_id=$brand.id;file=(Get-Item -LiteralPath $imagePath)} -TimeoutSec 30
    [void](Invoke-BCompose $record @('restart','db','redis','api','worker','beat','web'))
    [void](Invoke-BCompose $record @('up','-d','--wait','--wait-timeout','240'))
    Wait-BHttp "$($started.apiUrl)/health/ready"
    Wait-BHttp "$base/login"
    $sameUser = Request-B GET '/auth/me'
    $sameWorkspace = Request-B GET "/workspaces/$($workspace.id)"
    if ($sameUser.id -ne $user.id -or $sameWorkspace.id -ne $workspace.id) { throw 'Restart lost session or workspace.' }
    $persistedContent = Invoke-WebRequest "$base/api/v1$catalog/media/$($persistedMedia.id)/content" -WebSession $script:BSession -TimeoutSec 30
    if ($persistedContent.RawContentLength -ne $content.RawContentLength) { throw 'Restart lost media bytes.' }
    $apiWorkerVerified = $true
    $stage = 'real-browser'
    $savedBrowserUrl = $env:BCP_FOUNDATION_WEB_URL
    $savedFoundationProject = $env:BCP_FOUNDATION_PROJECT
    $savedWebBase = $env:WEB_BASE_URL
    Push-Location $script:BRoot
    try {
        $env:BCP_FOUNDATION_WEB_URL = $base
        $env:BCP_FOUNDATION_PROJECT = $project
        $env:WEB_BASE_URL = $base
        $browserOutput = @(& npx --no-install playwright test tests/e2e/full-stack-foundation.spec.ts --output ".runtime/$project-browser" 2>&1)
        $browserExit = $LASTEXITCODE
        Write-BPrivate "$script:BRoot/.runtime/$project-browser.log" (Protect-BDiagnostic ($browserOutput -join "`n"))
        if ($browserExit -ne 0) { throw "Real browser acceptance failed (exit=$browserExit)." }
        $browserVerified = $true
    } finally {
        $env:BCP_FOUNDATION_WEB_URL = $savedBrowserUrl
        $env:BCP_FOUNDATION_PROJECT = $savedFoundationProject
        $env:WEB_BASE_URL = $savedWebBase
        Pop-Location
    }
    $passed = $true
    $stage = 'passed'
} catch {
    # Never echo HTTP request bodies, cookies, raw native errors or response headers.
    Write-Warning "B full-stack verification failed at stage: $stage. Owned resources retained for diagnosis."
    if ($_.Exception.Message -match 'sanitized private diagnostic: (.+)$') {
        $diagnosticPath = $Matches[1]
        Write-Warning "Sanitized Docker diagnostic: $diagnosticPath"
    }
} finally {
    if ($permissionBlocked) {
        try { [void](Invoke-BCompose $record @('exec','-T','--user','0','api','chmod','0755','/data/catalog-media')) } catch { Write-Warning 'Disposable verifier media permissions require local inspection.' }
    }
    if (Test-Path -LiteralPath $recordPath) {
        $result = @{project=$project;passed=$passed;stage=$stage;coldBuild=(-not $SkipColdBuild);emptyProof="$project.empty.json";apiWorkerVerified=$apiWorkerVerified;browserVerified=$browserVerified;recordPath=$recordPath;checkedUtc=[DateTime]::UtcNow.ToString('o')}
        if ($SkipPull) { $result.skipPull = $true }
        if ($diagnosticPath) { $result.diagnosticPath = $diagnosticPath }
        if ($null -ne (Get-Variable started -ErrorAction SilentlyContinue)) { $result.webUrl=$started.webUrl; $result.apiUrl=$started.apiUrl }
        Write-BPrivate $resultPath ($result | ConvertTo-Json)
        if ($passed -and -not $KeepRunning) { & "$PSScriptRoot/stop-full-stack.ps1" -RecordPath $recordPath -RemoveVerificationVolumes }
        Write-Output ([pscustomobject]$result)
    }
}
if (-not $passed) { throw "B verification incomplete: $stage. No acceptance claimed." }
