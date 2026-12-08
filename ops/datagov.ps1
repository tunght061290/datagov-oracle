<#
.SYNOPSIS
  DataGov service manager (replaces RunServer/KillServer/runGui/run_*.bat).

.DESCRIPTION
  datagov start   [name...]   start everything (or the named services) in stage order, then the watchdog
  datagov stop    [name...]   stop everything (watchdog first) or only the named services (kept stopped)
  datagov restart [name...]   stop + start
  datagov status              table: state, pid, memory, uptime, log size
  datagov logs <name> [-Tail 100] [-Follow]     (name = a service, or "supervisor")
  datagov install-autostart   (elevated) start at boot via Task Scheduler, no login needed
  datagov uninstall-autostart (elevated)

  Services, order, options: ops\services.psd1.  Logs: logs\<name>.out.log / .err.log, logs\supervisor.log.
  Processes are created through WMI (Win32_Process.Create): hidden, not tied to the console or tool that ran
  this script, so closing a window can no longer kill a service.
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet('start', 'stop', 'restart', 'status', 'logs', 'watch', 'install-autostart', 'uninstall-autostart', 'help')]
    [string]$Command = 'status',
    [Parameter(Position = 1, ValueFromRemainingArguments = $true)]
    [string[]]$Names,
    [int]$Tail = 60,
    [switch]$Follow,
    [switch]$NoWatch,
    # another service set, e.g. ops\staging\staging.psd1 (isolated test stack)
    [string]$Config = ''
)

$ErrorActionPreference = 'Stop'
if (-not $Config) { $Config = Join-Path $PSScriptRoot 'services.psd1' }  # PS 5.1: $PSScriptRoot is empty in param defaults
$Cfg = Import-PowerShellDataFile $Config
# a config may turn the watchdog off (staging); production default: on
$UseWatchdog = -not ($Cfg.ContainsKey('Watchdog') -and -not $Cfg.Watchdog)
$LogDir = $Cfg.LogDir
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$SupLog = Join-Path $LogDir 'supervisor.log'
$WatchStopFile = Join-Path $LogDir 'watchdog.stop'
$TaskName = 'DataGov Services'
# Python services write Vietnamese text to redirected stdout: force UTF-8 or a print() can crash them.
$env:PYTHONUTF8 = '1'
$env:PYTHONIOENCODING = 'utf-8'

function Write-Sup([string]$Msg, [string]$Level = 'INFO') {
    $line = '{0} [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Level, $Msg
    try { Add-Content -Path $SupLog -Value $line -Encoding UTF8 } catch { }
    if ($Command -ne 'watch') {
        $color = 'Gray'
        if ($Level -eq 'WARN') { $color = 'Yellow' } elseif ($Level -eq 'ERROR') { $color = 'Red' } elseif ($Level -eq 'OK') { $color = 'Green' }
        Write-Host $line -ForegroundColor $color
    }
}

function Get-Svc([string[]]$SelNames) {
    $all = @($Cfg.Services)
    if (-not $SelNames -or $SelNames.Count -eq 0) { return $all }
    $sel = @()
    foreach ($n in $SelNames) {
        $s = $all | Where-Object { $_.Name -eq $n }
        if (-not $s) { throw ("Unknown service '{0}'. Known: {1}" -f $n, (($all | ForEach-Object { $_.Name }) -join ', ')) }
        $sel += $s
    }
    return $sel
}

function Get-AllProcs {
    return @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CommandLine, CreationDate, WorkingSetSize)
}

function Get-SvcProcs($Svc, $Procs) {
    return @($Procs | Where-Object {
            $_.Name -ieq $Svc.ProcessName -and $_.CommandLine -and (
                ($Svc.MatchRegex -and $_.CommandLine -match $Svc.MatchRegex) -or
                ($Svc.Match -and $_.CommandLine -like $Svc.Match)) -and
            -not ($Svc.Exclude -and $_.CommandLine -like $Svc.Exclude)
        })
}

function Invoke-RedisCli([string[]]$ArgList) {
    $old = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $port = 6379
    if ($Cfg.RedisPort) { $port = [int]$Cfg.RedisPort }   # staging config: its own Redis
    $all = @('-p', [string]$port) + $ArgList
    try { return @(& $Cfg.RedisCli @all 2>$null) } catch { return @() } finally { $ErrorActionPreference = $old }
}

function Test-Http([string]$Url, [bool]$AnyStatus) {
    try {
        $req = [System.Net.HttpWebRequest]::Create($Url)
        $req.Timeout = 3000
        $resp = $req.GetResponse()
        $code = [int]$resp.StatusCode
        $resp.Close()
        return ($AnyStatus -or $code -eq 200)
    } catch {
        $e = $_.Exception
        while ($e -and -not ($e -is [System.Net.WebException])) { $e = $e.InnerException }
        if ($e -and $e.Response) { $e.Response.Close(); return $AnyStatus }
        return $false
    }
}

function Test-Tcp([string]$HostPort, [int]$TimeoutMs = 1500) {
    $parts = $HostPort.Split(':')
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect($parts[0], [int]$parts[1], $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne($TimeoutMs)) { $client.EndConnect($iar); return $true }
        return $false
    } catch { return $false } finally { $client.Close() }
}

function Test-Ready($Svc) {
    $r = $Svc.Ready
    if (-not $r) { return $true }
    switch ($r.Type) {
        'redis' { return ((Invoke-RedisCli @('PING')) -join '') -match 'PONG' }
        'subscriber' {
            $o = @(Invoke-RedisCli @('PUBSUB', 'NUMSUB', $r.Channel))
            if ($o.Count -ge 2) { return ([int]$o[1] -ge 1) }
            return $false
        }
        'http' { return (Test-Http $r.Url ([bool]$r.AnyStatus)) }
        default { return $true }
    }
}

function Wait-Ready($Svc) {
    $timeout = 60
    if ($Svc.ReadyTimeoutSec) { $timeout = [int]$Svc.ReadyTimeoutSec }
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt $timeout) {
        if (Test-Ready $Svc) {
            Write-Sup ('{0}: ready in {1:N1}s' -f $Svc.Name, $sw.Elapsed.TotalSeconds) 'OK'
            return $true
        }
        # grace period: cmd.exe needs a moment to spawn the real process
        if ($sw.Elapsed.TotalSeconds -gt 5 -and @(Get-SvcProcs $Svc (Get-AllProcs)).Count -eq 0) {
            Write-Sup ('{0}: process exited during startup - see logs\{0}.err.log' -f $Svc.Name) 'ERROR'
            return $false
        }
        Start-Sleep -Milliseconds 500
    }
    Write-Sup ('{0}: not ready after {1}s (still running, continuing)' -f $Svc.Name, $timeout) 'WARN'
    return $false
}

function Move-OldLogs([string]$Name) {
    foreach ($kind in @('out', 'err')) {
        $f = Join-Path $LogDir ('{0}.{1}.log' -f $Name, $kind)
        if ((Test-Path $f) -and ((Get-Item $f).Length -gt 20MB)) {
            try {
                for ($i = 3; $i -ge 1; $i--) {
                    $src = '{0}.{1}' -f $f, $i
                    if ($i -eq 3 -and (Test-Path $src)) { Remove-Item $src -Force }
                    elseif (Test-Path $src) { Move-Item $src ('{0}.{1}' -f $f, ($i + 1)) -Force }
                }
                Move-Item $f ('{0}.1' -f $f) -Force
            } catch { Write-Sup ('{0}: log rotation skipped ({1})' -f $Name, $_.Exception.Message) 'WARN' }
        }
    }
}

function Invoke-SwapJar($Svc) {
    $jar = Join-Path $Svc.WorkDir $Svc.SwapJar
    $new = [IO.Path]::ChangeExtension($jar, '.new.jar')
    if (-not (Test-Path $new)) { return }
    $bdir = Join-Path $Cfg.Root 'backup\jars'
    New-Item -ItemType Directory -Force -Path $bdir | Out-Null
    $bak = Join-Path $bdir ('{0}.{1}.jar' -f [IO.Path]::GetFileNameWithoutExtension($jar), (Get-Date -Format 'yyyyMMdd_HHmmss'))
    # 20261126: a jar that cannot be replaced (ACL: only elevated Administrators may write it) must not stop the start:
    # it used to throw here and leave every later service down. Start on the current jar, keep the .new.jar for later.
    try {
        Copy-Item $jar $bak -Force -ErrorAction Stop
        Move-Item $new $jar -Force -ErrorAction Stop
        Write-Sup ('{0}: deployed {1} (previous jar saved as {2})' -f $Svc.Name, (Split-Path $new -Leaf), $bak) 'OK'
    } catch {
        if (Test-Path $bak) { Remove-Item $bak -Force -ErrorAction SilentlyContinue }
        Write-Sup ('{0}: {1} NOT deployed ({2}); starting the current jar' -f $Svc.Name, (Split-Path $new -Leaf), $_.Exception.Message) 'ERROR'
    }
}

function Start-Detached([string]$CmdLine, [string]$WorkDir) {
    $startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = $CmdLine; CurrentDirectory = $WorkDir; ProcessStartupInformation = $startup
    }
    if ($r.ReturnValue -ne 0) { throw ('Win32_Process.Create failed ({0}) for: {1}' -f $r.ReturnValue, $CmdLine) }
    return $r.ProcessId
}

function Start-One($Svc, $Procs) {
    $running = @(Get-SvcProcs $Svc $Procs)
    if ($running.Count -gt 0) {
        Write-Sup ('{0}: already running (pid {1})' -f $Svc.Name, (($running | ForEach-Object { $_.ProcessId }) -join ','))
        return
    }
    if ($Svc.WaitTcp -and -not (Test-Tcp $Svc.WaitTcp)) {
        Write-Sup ('{0}: waiting for {1} ...' -f $Svc.Name, $Svc.WaitTcp)
        $sw = [Diagnostics.Stopwatch]::StartNew()
        while (-not (Test-Tcp $Svc.WaitTcp)) {
            if ($sw.Elapsed.TotalSeconds -gt 600) { Write-Sup ('{0}: {1} still closed after 10 min' -f $Svc.Name, $Svc.WaitTcp) 'ERROR'; return }
            Start-Sleep -Seconds 3
        }
    }
    if ($Svc.SwapJar) { Invoke-SwapJar $Svc }
    Move-OldLogs $Svc.Name
    $exe = $Svc.Exe.Replace('{Python}', $Cfg.Python)
    $out = Join-Path $LogDir ('{0}.out.log' -f $Svc.Name)
    $err = Join-Path $LogDir ('{0}.err.log' -f $Svc.Name)
    # 20261126: right after a stop the old cmd wrapper may still hold its >> handle on the log for a moment: retry, and
    # never let the header line block the start (a full restart once stopped here with every service down)
    $hdr = '===== {0} start {1}' -f $Svc.Name, (Get-Date -Format 's')
    for ($i = 0; $i -lt 10; $i++) {
        try { Add-Content -Path $out -Value $hdr -Encoding UTF8 -ErrorAction Stop; break }
        catch { if ($i -eq 9) { Write-Sup ('{0}: log header not written ({1})' -f $Svc.Name, $_.Exception.Message) 'WARN' } else { Start-Sleep -Milliseconds 500 } }
    }
    # cmd /s /c keeps the quoting literal; >> appends so a crash's last lines survive the restart.
    # WMI-created processes get the user's registry environment, not ours: set what the services need here.
    $envSet = 'set PYTHONUTF8=1&& set PYTHONIOENCODING=utf-8&& '
    if ($Svc.Env) { foreach ($k in $Svc.Env.Keys) { $envSet += ('set {0}={1}&& ' -f $k, $Svc.Env[$k]) } }
    $cmd = 'cmd.exe /d /s /c "{4}"{0}" {1} >>"{2}" 2>>"{3}""' -f $exe, $Svc.Args, $out, $err, $envSet
    $wrapperPid = Start-Detached $cmd $Svc.WorkDir
    Write-Sup ('{0}: started (wrapper pid {1})' -f $Svc.Name, $wrapperPid)
}

function Stop-One($Svc) {
    $ps = @(Get-SvcProcs $Svc (Get-AllProcs))
    if ($ps.Count -eq 0) { Write-Sup ('{0}: not running' -f $Svc.Name); return }
    if ($Svc.StopWith -eq 'redis-shutdown') {
        Invoke-RedisCli @('SHUTDOWN', 'SAVE') | Out-Null
        for ($i = 0; $i -lt 40 -and @(Get-SvcProcs $Svc (Get-AllProcs)).Count -gt 0; $i++) { Start-Sleep -Milliseconds 500 }
        $ps = @(Get-SvcProcs $Svc (Get-AllProcs))
    }
    foreach ($p in $ps) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    for ($i = 0; $i -lt 20 -and @(Get-SvcProcs $Svc (Get-AllProcs)).Count -gt 0; $i++) { Start-Sleep -Milliseconds 500 }
    if (@(Get-SvcProcs $Svc (Get-AllProcs)).Count -gt 0) { Write-Sup ('{0}: still running after stop' -f $Svc.Name) 'ERROR' }
    else { Write-Sup ('{0}: stopped' -f $Svc.Name) }
}

function Get-WatchdogProcs {
    return @(Get-AllProcs | Where-Object { $_.Name -ieq 'powershell.exe' -and $_.CommandLine -like '*datagov.ps1" watch*' -and $_.ProcessId -ne $PID })
}

function Start-Watchdog {
    if (-not $UseWatchdog) { return }
    if (@(Get-WatchdogProcs).Count -gt 0) { return }
    if (Test-Path $WatchStopFile) { Remove-Item $WatchStopFile -Force }
    $script = Join-Path $PSScriptRoot 'datagov.ps1'
    $wpid = Start-Detached ('powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" watch' -f $script) $Cfg.Root
    Write-Sup ('watchdog: started (pid {0}) - restarts a service that dies (logs\supervisor.log)' -f $wpid)
}

function Stop-Watchdog {
    if (-not $UseWatchdog) { return }   # a staging config must never stop the production watchdog
    $w = @(Get-WatchdogProcs)
    if ($w.Count -eq 0) { return }
    Set-Content -Path $WatchStopFile -Value 'stop'
    Start-Sleep -Seconds 1
    foreach ($p in $w) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    if (Test-Path $WatchStopFile) { Remove-Item $WatchStopFile -Force }
    Write-Sup 'watchdog: stopped'
}

function Get-DisabledFile([string]$Name) { return (Join-Path $LogDir ('{0}.disabled' -f $Name)) }

function Invoke-Start([string[]]$SelNames) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $svcs = Get-Svc $SelNames
    $groups = $svcs | Group-Object { [int]$_.Stage } | Sort-Object { [int]$_.Name }
    foreach ($g in $groups) {
        $procs = Get-AllProcs
        # clear the "stopped by hand" marker only when this stage starts: during "restart java web" the watchdog
        # must not bring web back on its own while java is still starting
        foreach ($s in $g.Group) { $d = Get-DisabledFile $s.Name; if (Test-Path $d) { Remove-Item $d -Force } }
        foreach ($s in $g.Group) { Start-One $s $procs }
        foreach ($s in $g.Group) { Wait-Ready $s | Out-Null }
    }
    if (-not $NoWatch) { Start-Watchdog }
    Write-Sup ('start finished in {0:N1}s' -f $sw.Elapsed.TotalSeconds) 'OK'
    Show-Status
}

function Invoke-Stop([string[]]$SelNames) {
    $all = (-not $SelNames -or $SelNames.Count -eq 0)
    if ($all) { Stop-Watchdog }
    $svcs = Get-Svc $SelNames | Sort-Object { [int]$_.Stage } -Descending
    foreach ($s in $svcs) {
        if (-not $all) { Set-Content -Path (Get-DisabledFile $s.Name) -Value 'stopped by hand' }  # watchdog leaves it down
        Stop-One $s
    }
}

function Show-Status {
    $procs = Get-AllProcs
    $rows = foreach ($s in $Cfg.Services) {
        $ps = @(Get-SvcProcs $s $procs)
        $state = 'stopped'
        if ($ps.Count -gt 0) { if (Test-Ready $s) { $state = 'READY' } else { $state = 'running (not ready)' } }
        elseif (Test-Path (Get-DisabledFile $s.Name)) { $state = 'stopped (by hand)' }
        $root = @($ps | Where-Object { $parent = $_.ParentProcessId; -not ($ps | Where-Object { $_.ProcessId -eq $parent }) })
        $since = ''
        if ($root.Count -gt 0 -and $root[0].CreationDate) { $since = $root[0].CreationDate.ToString('MM-dd HH:mm') }
        $logMb = 0
        foreach ($kind in @('out', 'err')) { $f = Join-Path $LogDir ('{0}.{1}.log' -f $s.Name, $kind); if (Test-Path $f) { $logMb += (Get-Item $f).Length / 1MB } }
        [pscustomobject]@{
            Service = $s.Name; Stage = $s.Stage; State = $state
            PID = (($root | ForEach-Object { $_.ProcessId }) -join ',')
            'Mem MB' = [math]::Round((($ps | Measure-Object WorkingSetSize -Sum).Sum) / 1MB)
            Since = $since; 'Log MB' = [math]::Round($logMb, 1)
        }
    }
    $rows | Format-Table -AutoSize | Out-String -Width 160 | Write-Host
    $w = @(Get-WatchdogProcs)
    if (-not $UseWatchdog) { Write-Host "watchdog: off for this config" } elseif ($w.Count -gt 0) { Write-Host ('watchdog: running (pid {0})' -f $w[0].ProcessId) } else { Write-Host 'watchdog: not running' -ForegroundColor Yellow }
}

function Invoke-Watch {
    Write-Sup ('watchdog: loop started (pid {0})' -f $PID)
    $history = @{}
    while ($true) {
        if (Test-Path $WatchStopFile) { Write-Sup 'watchdog: stop requested'; break }
        try {
            $procs = Get-AllProcs
            foreach ($s in ($Cfg.Services | Sort-Object { [int]$_.Stage })) {
                if (@(Get-SvcProcs $s $procs).Count -gt 0) { continue }
                if (Test-Path (Get-DisabledFile $s.Name)) { continue }
                $now = Get-Date
                $recent = @($history[$s.Name] | Where-Object { $_ -gt $now.AddMinutes(-10) })
                if ($recent.Count -ge 5) {
                    Set-Content -Path (Get-DisabledFile $s.Name) -Value 'crash loop: 5 restarts in 10 min'
                    Write-Sup ('{0}: 5 restarts in 10 min - giving up, fix it then "datagov start {0}"' -f $s.Name) 'ERROR'
                    continue
                }
                Write-Sup ('{0}: down -> restarting' -f $s.Name) 'WARN'
                Start-One $s $procs
                $history[$s.Name] = @($recent + $now)
            }
        } catch {
            Write-Sup ('watchdog: {0}' -f $_.Exception.Message) 'ERROR'
        }
        Start-Sleep -Seconds 10
    }
}

function Show-Logs([string]$Name) {
    if ($Name -eq 'supervisor') { $files = @($SupLog) }
    else {
        Get-Svc @($Name) | Out-Null
        $files = @((Join-Path $LogDir ('{0}.out.log' -f $Name)), (Join-Path $LogDir ('{0}.err.log' -f $Name)))
    }
    if ($Follow) { Get-Content -Path $files[0] -Tail $Tail -Wait -Encoding UTF8; return }
    foreach ($f in $files) {
        if (Test-Path $f) { Write-Host ('----- {0}' -f $f) -ForegroundColor Cyan; Get-Content -Path $f -Tail $Tail -Encoding UTF8 }
    }
}

function Test-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    return (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

switch ($Command) {
    'start' { Invoke-Start $Names }
    'stop' { Invoke-Stop $Names; if (-not $Names) { Show-Status } }
    'restart' { Invoke-Stop $Names; Invoke-Start $Names }
    'status' { Show-Status }
    'logs' { if (-not $Names) { throw 'usage: datagov logs <service|supervisor> [-Tail N] [-Follow]' }; Show-Logs $Names[0] }
    'watch' { Invoke-Watch }
    'install-autostart' {
        if (-not (Test-Admin)) { throw 'Run this from an elevated prompt (Run as administrator).' }
        $script = Join-Path $PSScriptRoot 'datagov.ps1'
        $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" start' -f $script) -WorkingDirectory $Cfg.Root
        $trigger = New-ScheduledTaskTrigger -AtStartup
        $trigger.Delay = 'PT2M'
        $principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType S4U -RunLevel Highest
        $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -StartWhenAvailable
        Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
        Write-Sup ('autostart: task "{0}" registered (at boot + 2 min, user {1})' -f $TaskName, $env:USERNAME) 'OK'
    }
    'uninstall-autostart' {
        if (-not (Test-Admin)) { throw 'Run this from an elevated prompt (Run as administrator).' }
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Sup ('autostart: task "{0}" removed' -f $TaskName) 'OK'
    }
    default { Get-Help $PSCommandPath -Detailed }
}
