#Requires -RunAsAdministrator
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$result = [ordered]@{ restartNeeded = $false; features = @(); error = $null }
try {
    foreach ($name in @('Microsoft-Windows-Subsystem-Linux','VirtualMachinePlatform')) {
        $state = Enable-WindowsOptionalFeature -Online -FeatureName $name -All -NoRestart
        $result.features += @{name=$name;restartNeeded=[bool]$state.RestartNeeded}
        $result.restartNeeded = $result.restartNeeded -or [bool]$state.RestartNeeded
    }
} catch { $result.error = $_.Exception.Message }
finally {
    $directory = Join-Path $root '.runtime'
    New-Item -ItemType Directory -Path $directory -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $directory 'windows-features.json'), ($result | ConvertTo-Json -Depth 4), [Text.UTF8Encoding]::new($false))
}
# Intentionally never restart Windows here.
if ($result.error) { exit 1 }
