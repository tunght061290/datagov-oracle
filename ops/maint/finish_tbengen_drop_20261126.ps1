# Run from an ELEVATED PowerShell (Run as administrator).
# Why: the 31 Oracle TBENGEN% tables (all empty, no new-flow model uses them) cannot be dropped while 3 zombie
# sessions from 2026-11-18 (python clients killed long ago, status KILLED, wait 'PGA memory operation') still hold
# library-cache locks on them and on the 142 legacy VW_* views that reference them. ALTER SYSTEM KILL SESSION already
# ran (that is why they are KILLED); only the OS thread is left, which orakill removes.
# The drop is WITHOUT PURGE: FLASHBACK TABLE <name> TO BEFORE DROP restores a table.
$ErrorActionPreference = 'Stop'
$py = 'C:\app_datagov\service\PubSubLineage\venv31317\Scripts\python.exe'
$tool = 'C:\app_datagov\ops\maint\drop_tbengen_oracle.py'
Push-Location 'C:\app_datagov\service'
try {
    Write-Host '== zombie sessions (SID, SERIAL#, SPID) still KILLED:'
    $check = @'
import sys; sys.path.insert(0, r"C:\app_datagov\service")
from Ora2SrCompiler.cli import Config, ora_connect
c = ora_connect(Config()).cursor()
c.execute("SELECT p.SPID FROM V$SESSION s JOIN V$PROCESS p ON p.ADDR = s.PADDR WHERE s.STATUS = 'KILLED' AND s.USERNAME = 'C##DATADMIN' AND s.PROGRAM LIKE '%python%' AND s.LOGON_TIME < SYSDATE - 1")
print(" ".join(r[0] for r in c.fetchall()))
'@
    $spids = ([string]($check | & $py -)).Trim()
    if ($spids) {
        Write-Host "   $spids"
        foreach ($spid in ($spids -split '\s+' | Where-Object { $_ })) {
            Write-Host "orakill VNPTDATA $spid"
            & 'E:\Oracle\bin\orakill.exe' VNPTDATA $spid
        }
        Start-Sleep -Seconds 5
    } else {
        Write-Host '   (none)'
    }
    Write-Host '== drop TBENGEN% (refuses if any table is not empty)'
    & $py $tool drop 'C:\app_datagov\ops\maint\tbengen_dropped_20261126.json'
} finally {
    Pop-Location
}
