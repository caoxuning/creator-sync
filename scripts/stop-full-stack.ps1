[CmdletBinding()]
param([string]$RecordPath = "$PSScriptRoot/../.runtime/bcp-full-stack.json", [switch]$RemoveVerificationVolumes)
. "$PSScriptRoot/../tests/infra-common.ps1"
$record = Read-BRecord $RecordPath
$argsList = @('down','--remove-orphans')
if ($RemoveVerificationVolumes) {
    if (-not $record.verification -or $record.project -notmatch '^bcp-full-stack-verify-[a-f0-9]{12}$') { throw 'Volume deletion is restricted to owned disposable verification projects.' }
    $argsList += '--volumes'
}
[void](Invoke-BCompose $record $argsList)
Write-Output $(if ($RemoveVerificationVolumes) { 'Owned verification stack and disposable volumes removed; private record retained.' } else { 'Owned stack removed; all volumes and private resume record retained.' })
