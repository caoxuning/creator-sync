Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$script:BRoot = Split-Path $PSScriptRoot -Parent
function Assert-BProject([string]$Project) {
    if ($Project -cnotmatch '^bcp-full-stack(?:-[a-z0-9]+)*$' -or $Project.Length -gt 60) { throw 'Only lowercase bcp-full-stack[-suffix] projects are allowed.' }
}
function Get-BPortCandidates([int]$Preferred) {
    if ($Preferred -lt 9000 -or $Preferred -gt 9999) { throw 'Ports must be 9000-9999.' }
    return @($Preferred..9999) + @(9000..9999 | Where-Object { $_ -lt $Preferred })
}
function Find-BPort([int]$Preferred, [int[]]$Exclude = @()) {
    foreach ($port in @(Get-BPortCandidates $Preferred)) {
        if ($port -in @(9001,9002) -or $port -in $Exclude) { continue }
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port)
        try { $listener.Start(); return $port } catch [Net.Sockets.SocketException] {} finally { $listener.Stop() }
    }
    throw 'No free unprotected 9xxx port.'
}
function New-BSecret { return [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant() }
function Protect-BFile([string]$Path) {
    if ($IsWindows) {
        $acl = [Security.AccessControl.FileSecurity]::new()
        $acl.SetAccessRuleProtection($true, $false)
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
        $acl.SetOwner($sid)
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'Allow'))
        Set-Acl -LiteralPath $Path -AclObject $acl
    } else { [IO.File]::SetUnixFileMode($Path, [IO.UnixFileMode]::UserRead -bor [IO.UnixFileMode]::UserWrite) }
}
function Write-BPrivate([string]$Path, [string]$Content) {
    # CreateNew refuses both accidental overwrite and competing starts.
    $stream = [IO.File]::Open($Path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try {
        Protect-BFile $Path
        $bytes = [Text.UTF8Encoding]::new($false).GetBytes($Content)
        $stream.Write($bytes, 0, $bytes.Length)
    } finally { $stream.Dispose() }
}
function Find-BDocker {
    $command = Get-Command docker -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    if ($IsWindows) {
        $installed = Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe'
        if (Test-Path -LiteralPath $installed) { return $installed }
    }
    throw 'Docker CLI not found. No system installation was attempted.'
}
function Invoke-BNative([string]$File, [string[]]$Arguments) {
    $info = [Diagnostics.ProcessStartInfo]::new($File)
    $info.UseShellExecute = $false
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    foreach ($argument in $Arguments) { $info.ArgumentList.Add($argument) }
    $process = [Diagnostics.Process]::Start($info)
    try {
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        $process.WaitForExit()
        return @{exitCode=$process.ExitCode;stdout=$stdout.GetAwaiter().GetResult();stderr=$stderr.GetAwaiter().GetResult()}
    } finally { $process.Dispose() }
}
function Invoke-BDocker([string[]]$Arguments) {
    $native = Invoke-BNative (Find-BDocker) $Arguments
    if ($native.exitCode -ne 0) {
        $exitCode = $native.exitCode
        $stage = @($Arguments | Where-Object { $_ -in @('build','up','exec','run','down','restart','stop','config','info','inspect','ls') } | Select-Object -First 1)
        $category = if ($stage.Count) { 'docker-' + $stage[0] } else { 'docker-command' }
        $sanitized = Protect-BDiagnostic ($native.stdout + "`n" + $native.stderr)
        [void][IO.Directory]::CreateDirectory("$script:BRoot/.runtime")
        $diagnostic = "$script:BRoot/.runtime/b-infra-$([Guid]::NewGuid().ToString('N')).diagnostic.json"
        Write-BPrivate $diagnostic (@{stage=$category;exitCode=$exitCode;output=$sanitized;checkedUtc=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json)
        throw "Docker stage=$category exit=$exitCode; sanitized private diagnostic: $diagnostic"
    }
    return $native.stdout
}
function Protect-BDiagnostic([string]$Text) {
    foreach ($key in @('POSTGRES_PASSWORD','POSTGRES_ADMIN_PASSWORD','REDIS_PASSWORD','BCP_OWNER')) {
        $secret = [Environment]::GetEnvironmentVariable($key)
        if ($secret) { $Text = $Text.Replace($secret, '[redacted]').Replace([Uri]::EscapeDataString($secret), '[redacted]') }
    }
    $Text = $Text -replace '(?i)([a-z][a-z0-9+.-]*://[^/\s:@]*:)[^@\s/]+@', '$1[redacted]@'
    return $Text -replace '(?im)((?:POSTGRES_PASSWORD|POSTGRES_ADMIN_PASSWORD|BCP_DATABASE_PASSWORD|REDIS_PASSWORD|BCP_OWNER)\s*[:=]\s*)[^\s,;]+', '$1[redacted]'
}
function Invoke-BCompose($Record, [string[]]$Arguments) {
    # Process env outranks --env-file in Compose. Pin only this record's generated keys.
    $values = ConvertFrom-StringData (Get-Content -LiteralPath $Record.envPath -Raw)
    $saved = @{}
    try {
        foreach ($key in @('BCP_PROJECT','BCP_OWNER','WEB_PORT','API_PORT','POSTGRES_PASSWORD','POSTGRES_ADMIN_PASSWORD','REDIS_PASSWORD')) {
            $saved[$key] = [Environment]::GetEnvironmentVariable($key)
            [Environment]::SetEnvironmentVariable($key, $values[$key])
        }
        Invoke-BDocker (@('compose', '--project-name', $Record.project, '--env-file', $Record.envPath, '-f', "$script:BRoot/infra/full-stack.compose.yaml") + $Arguments)
    } finally { foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key]) } }
}
function Get-BResources([string]$Project) {
    $items = @()
    foreach ($kind in @('container','volume','network')) {
        $args = if ($kind -eq 'container') { @('container','ls','-aq') } else { @($kind,'ls','-q') }
        $ids = Invoke-BDocker ($args + @('--filter', "label=com.docker.compose.project=$Project"))
        foreach ($id in @($ids -split '\r?\n' | Where-Object { $_ })) {
            $info = @(Invoke-BDocker @($kind,'inspect',$id) | ConvertFrom-Json)[0]
            $labels = if ($kind -eq 'container') { $info.Config.Labels } else { $info.Labels }
            $items += [pscustomobject]@{ kind=$kind; id=$id; labels=$labels }
        }
    }
    return $items
}
function Assert-BOwnership($Record) {
    Assert-BProject $Record.project
    foreach ($item in @(Get-BResources $Record.project)) {
        if ($item.labels.'io.bcp.owner' -ne $Record.owner) { throw 'Resource ownership mismatch; refusing operation.' }
    }
    # Also reject predictable named resources carrying a missing/different project label.
    foreach ($kind in @('volume','network')) {
        $suffixes = if ($kind -eq 'volume') { @('postgres','redis','media') } else { @('private','edge') }
        $all = (Invoke-BDocker @($kind,'ls','--format','{{.Name}}')) -split '\r?\n'
        foreach ($suffix in $suffixes) {
            $name = "$($Record.project)_$suffix"
            if ($name -notin $all) { continue }
            $info = @(Invoke-BDocker @($kind,'inspect',$name) | ConvertFrom-Json)[0]
            if ($info.Labels.'com.docker.compose.project' -ne $Record.project -or $info.Labels.'io.bcp.owner' -ne $Record.owner) { throw 'Named resource collision; refusing operation.' }
        }
    }
}
function Read-BRecord([string]$Path) {
    $pathFull = [IO.Path]::GetFullPath($Path)
    $runtime = [IO.Path]::GetFullPath("$script:BRoot/.runtime") + [IO.Path]::DirectorySeparatorChar
    if (-not $pathFull.StartsWith($runtime, [StringComparison]::OrdinalIgnoreCase)) { throw 'Record must be inside this project .runtime.' }
    $record = Get-Content -LiteralPath $pathFull -Raw | ConvertFrom-Json
    Assert-BProject $record.project
    $expectedEnv = [IO.Path]::GetFullPath("$script:BRoot/.runtime/$($record.project).env")
    if ($record.envPath -ne $expectedEnv -or $pathFull -ne [IO.Path]::GetFullPath("$script:BRoot/.runtime/$($record.project).json") -or $record.owner -cnotmatch '^[a-f0-9]{64}$') { throw 'Invalid ownership record.' }
    $envText = Get-Content -LiteralPath $expectedEnv -Raw
    if ($envText -notmatch "(?m)^BCP_OWNER=$($record.owner)\r?$" -or $envText -notmatch "(?m)^BCP_PROJECT=$($record.project)\r?$") { throw 'Private env does not match ownership record.' }
    $values = ConvertFrom-StringData $envText
    foreach ($key in @('POSTGRES_PASSWORD','POSTGRES_ADMIN_PASSWORD','REDIS_PASSWORD')) {
        if ($values[$key] -cnotmatch '^[a-f0-9]{64}$') { throw 'Invalid generated private env.' }
    }
    if ($values.POSTGRES_PASSWORD -eq $values.POSTGRES_ADMIN_PASSWORD) { throw 'Application and administrator passwords must differ.' }
    foreach ($key in @('webPort','apiPort')) {
        if ($record.$key -lt 9000 -or $record.$key -gt 9999 -or $record.$key -in @(9001,9002)) { throw 'Invalid saved port.' }
    }
    if ($record.webPort -eq $record.apiPort -or $values.WEB_PORT -ne [string]$record.webPort -or $values.API_PORT -ne [string]$record.apiPort) { throw 'Saved port mismatch.' }
    Assert-BOwnership $record
    return $record
}
function Wait-BHttp([string]$Url, [int]$Seconds = 180) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try { $r = Invoke-WebRequest $Url -TimeoutSec 5 -SkipHttpErrorCheck; if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 400) { return } } catch {}
        Start-Sleep -Seconds 2
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'HTTP readiness deadline exceeded.'
}
