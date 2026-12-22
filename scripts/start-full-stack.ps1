[CmdletBinding()]
param(
    [string]$ProjectName = 'bcp-full-stack',
    [int]$WebPort = 9041,
    [int]$ApiPort = 9042,
    [switch]$Resume,
    [switch]$ColdBuild,
    [switch]$SkipPull,
    [switch]$Verification
)
. "$PSScriptRoot/../tests/infra-common.ps1"
Assert-BProject $ProjectName
if ($Verification -and $ProjectName -notmatch '^bcp-full-stack-verify-[a-f0-9]{12}$') { throw 'Verification requires a fresh unique verifier name.' }
if ($Verification -and $Resume) { throw 'Verification cannot resume existing data.' }
[void](Invoke-BDocker @('info','--format','{{.ServerVersion}}'))
$recordPath = [IO.Path]::GetFullPath("$script:BRoot/.runtime/$ProjectName.json")
$envPath = [IO.Path]::GetFullPath("$script:BRoot/.runtime/$ProjectName.env")
if ($Resume) {
    $record = Read-BRecord $recordPath
    if ((Find-BPort $record.webPort @()) -ne $record.webPort -or (Find-BPort $record.apiPort @()) -ne $record.apiPort) {
        # Running owned containers may already hold their ports. Compose does not rebind them.
        $running = Invoke-BCompose $record @('ps','--status','running','--quiet')
        if (-not $running) { throw 'Saved ports are occupied; do not resume until they are free.' }
    }
} else {
    if ((Test-Path -LiteralPath $envPath) -or (Test-Path -LiteralPath $recordPath)) { throw 'Private env/record already exists. Use -Resume explicitly.' }
    $record = [pscustomobject]@{ project=$ProjectName; owner=(New-BSecret); envPath=$envPath; webPort=(Find-BPort $WebPort @()); apiPort=0; verification=[bool]$Verification; createdUtc=[DateTime]::UtcNow.ToString('o') }
    $record.apiPort = Find-BPort $ApiPort @($record.webPort)
    if (@(Get-BResources $ProjectName).Count) { throw 'Project resources already exist; explicit matching -Resume required.' }
    Assert-BOwnership $record
    [void][IO.Directory]::CreateDirectory("$script:BRoot/.runtime")
    $envText = "BCP_PROJECT=$ProjectName`nBCP_OWNER=$($record.owner)`nWEB_PORT=$($record.webPort)`nAPI_PORT=$($record.apiPort)`nPOSTGRES_PASSWORD=$(New-BSecret)`nPOSTGRES_ADMIN_PASSWORD=$(New-BSecret)`nREDIS_PASSWORD=$(New-BSecret)`n"
    Write-BPrivate $envPath $envText
    Write-BPrivate $recordPath ($record | ConvertTo-Json)
}
[void](Invoke-BCompose $record @('config','--quiet'))
$buildArgs = @('build')
if (-not $SkipPull) { $buildArgs += '--pull' }
if ($ColdBuild) { $buildArgs += '--no-cache' }
if ($SkipPull) { Write-Host 'Building isolated full stack without pulling base images (local images/cache only).' } else { Write-Host 'Building isolated full stack from locks (this can take several minutes).' }
[void](Invoke-BCompose $record $buildArgs)
# Before migrations, prove this verifier started with a genuinely empty DB/media/Redis.
if ($Verification) {
    [void](Invoke-BCompose $record @('up','-d','--wait','db','redis'))
    $count = Invoke-BCompose $record @('exec','-T','db','psql','-U','bcp','-d','bcp','-Atc',"SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
    if ($count.Trim() -ne '0') { throw 'Verification database is not empty.' }
    $redisCount = Invoke-BCompose $record @('exec','-T','redis','sh','-ec','REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli dbsize')
    if ($redisCount.Trim() -ne '0') { throw 'Verification Redis is not empty.' }
    $mediaCount = Invoke-BCompose $record @('run','--rm','--no-deps','api','python','-c',"from pathlib import Path; print(len(list(Path('/data/catalog-media').iterdir())))")
    if ($mediaCount.Trim() -ne '0') { throw 'Verification media is not empty.' }
    Write-BPrivate "$script:BRoot/.runtime/$ProjectName.empty.json" '{"databaseTables":0,"redisKeys":0,"mediaFiles":0,"beforeMigrations":true}'
}
[void](Invoke-BCompose $record @('up','-d','--wait','--wait-timeout','240'))
Wait-BHttp "http://127.0.0.1:$($record.apiPort)/health/ready"
Wait-BHttp "http://127.0.0.1:$($record.webPort)/login"
[pscustomobject]@{ project=$record.project; recordPath=$recordPath; webUrl="http://127.0.0.1:$($record.webPort)"; apiUrl="http://127.0.0.1:$($record.apiPort)" }
