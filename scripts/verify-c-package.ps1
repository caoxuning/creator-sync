[CmdletBinding()]
param([ValidatePattern('^http://127\.0\.0\.1:9\d{3}$')][string]$WebUrl='http://127.0.0.1:9001')
. "$PSScriptRoot/common.ps1"
. "$PSScriptRoot/../tests/infra-common.ps1"
Set-Location -LiteralPath $ProjectRoot
Read-LocalEnvironment
$env:TEST_DATABASE_URL=$env:DATABASE_URL
$env:PYTHONPATH=Join-Path $ProjectRoot 'apps/api'
$savedWeb=$env:WEB_BASE_URL
$env:WEB_BASE_URL=$WebUrl
$id='c-package-verify-'+[Guid]::NewGuid().ToString('N').Substring(0,12)
$stage='api'
$result=@{package='C';passed=$false;apiVerified=$false;nodeVerified=$false;browserVerified=$false;run=$id}
function Run-C([string]$File,[string[]]$Arguments,[string]$Label){
    Write-Host "C acceptance: $Label"
    $native=Invoke-BNative $File $Arguments
    Write-BPrivate "$ProjectRoot/.runtime/$id-$Label.log" (Protect-BDiagnostic ($native.stdout+"`n"+$native.stderr))
    if($native.exitCode -ne 0){throw "C stage failed: $Label (exit=$($native.exitCode)); inspect the private log."}
}
try{
    [void][IO.Directory]::CreateDirectory("$ProjectRoot/.runtime")
    $tests=@('test_invitation_decline.py','test_integration.py','test_security.py','test_policies.py','test_brand_role_foundation.py') | ForEach-Object {"apps/api/tests/$_"}
    $tests+=@(
        'apps/api/tests/test_cooperations.py::test_creator_profile_endpoint_exists_on_real_pg',
        'apps/api/tests/test_cooperations.py::test_contract_snapshot_profile_and_real_workspace_link',
        'apps/api/tests/test_cooperations.py::test_creator_four_roles',
        'apps/api/tests/test_cooperations.py::test_profile_email_can_be_cleared_and_conflicting_version_rejected',
        'apps/api/tests/test_platform_accounts.py::test_platform_capabilities_safe_dto_and_no_public_grant',
        'apps/api/tests/test_platform_accounts.py::test_eight_team_roles_cannot_enter_platform',
        'apps/api/tests/test_platform_accounts.py::test_cli_grant_revoke_existing_only_and_last_admin',
        'apps/api/tests/test_platform_accounts.py::test_paused_password_sessions_recovery_and_direct_issuance'
    )
    Run-C "$ProjectRoot/.venv/Scripts/python.exe" (@('-m','pytest')+$tests+@('-q','--tb=short',"--junitxml=.runtime/$id-api.xml")) 'api'
    [xml]$xml=Get-Content "$ProjectRoot/.runtime/$id-api.xml" -Raw
    $result.apiTests=(@($xml.testsuites.testsuite)|ForEach-Object {[int]$_.tests}|Measure-Object -Sum).Sum
    $result.apiSkipped=(@($xml.testsuites.testsuite)|ForEach-Object {[int]$_.skipped}|Measure-Object -Sum).Sum
    if($result.apiSkipped -ne 0){throw 'C PostgreSQL acceptance contains skipped tests.'}
    $result.apiVerified=$true
    $stage='node'
    Run-C (Get-Command node).Source @('--test','apps/web/tests/domain.test.mjs','apps/web/tests/workspace-entry.test.mjs','apps/web/tests/role-views.test.mjs','apps/web/tests/dev-roles.test.mjs','apps/web/tests/dev-role-navigation.test.mjs','apps/web/tests/dev-role-creator.test.mjs','apps/web/tests/dev-role-demo.test.mjs','apps/web/tests/dev-role-demo-save.test.mjs') 'node'
    $result.nodeVerified=$true
    $stage='browser'
    Run-C (Get-Command node).Source @('node_modules/@playwright/test/cli.js','test','tests/e2e/invitation-decline.spec.ts','tests/e2e/acceptance-af.spec.ts','--grep','recipient confirms|refusal errors|accept requires|recipient can refuse|recipient registration|AF real browser registration','--output',".runtime/$id-browser") 'browser'
    $result.browserVerified=$true
    $result.passed=$true
    $stage='passed'
}finally{
    $env:WEB_BASE_URL=$savedWeb
    $result.stage=$stage
    $result.checkedUtc=[DateTime]::UtcNow.ToString('o')
    Write-BPrivate "$ProjectRoot/.runtime/$id.result.json" ($result|ConvertTo-Json)
    Write-Output ([pscustomobject]$result)
}
if(-not $result.passed){throw 'C acceptance incomplete; no package acceptance claimed.'}
