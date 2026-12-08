# DataGov services - the ONE place that says what runs, in which order, with which options.
# Used by ops\datagov.ps1 (entry point: C:\app_datagov\datagov.cmd). Edit here, then: datagov restart <name>
#
# Stage     : services of the same stage start together; a stage starts when the previous one is READY.
# Exclude   : wildcard of command lines to ignore (the staging stack carries the marker dg-staging).
# Match     : wildcard on the process command line (MatchRegex = regex) - finds an already-running copy,
#             so a service started by hand is adopted, never duplicated.
# Ready     : redis = PING | subscriber = PUBSUB NUMSUB <Channel> >= 1 | http = URL answers (AnyStatus: any code)
# WaitTcp   : host:port that must accept connections before starting (Oracle after a reboot).
# SwapJar   : if <Jar>.new.jar exists at start, the current jar goes to backup\jars\ and the new one takes its place
#             (deploy = copy the new jar as *.new.jar, then "datagov restart java"; rollback = copy the backup back).
@{
    Root     = 'C:\app_datagov'
    LogDir   = 'C:\app_datagov\logs'
    RedisCli = 'C:\Redis\redis-cli.exe'
    # 20261120: Python 3.13.17 (portable, C:\tools\python-3.13.17) + packages upgraded within their major version.
    # Rebuild: see service\requirements.txt. The retired venv313 (rollback) is in E:\DATAGOV_ARCHIVE\app_datagov_cleanup_20261125.
    Python   = 'C:\app_datagov\service\PubSubLineage\venv31317\Scripts\python.exe'

    Services = @(
        @{
            Name = 'redis'; Stage = 1
            Exe = 'C:\Redis\redis-server.exe'; Args = 'redis.windows.conf'; WorkDir = 'C:\Redis'
            ProcessName = 'redis-server.exe'; Match = '*redis.windows.conf*'
            Ready = @{ Type = 'redis' }; ReadyTimeoutSec = 30
            StopWith = 'redis-shutdown'   # SHUTDOWN SAVE: keeps sessions/caches across restarts
        }
        @{
            Name = 'java'; Stage = 2
            # Temurin 25 LTS, portable (C:\tools). Rollback: Exe = 'java' (system JDK 17) + datagov restart java.
            Exe = 'C:\tools\jdk-25.0.5+8\bin\java.exe'
            # Heap: live set measured ~110 MB (gc logs 19-20/11); 28 GB starved Oracle (same box) of memory.
            # SoftMaxHeapSize keeps ZGC around 6 GB, bursts (Excel export) may use up to 12 GB, unused memory is
            # returned to Windows. ZGC is generational on JDK 25. ExitOnOutOfMemoryError: a broken JVM exits and the
            # watchdog restarts it. stdout/stderr.encoding: JDK 19+ would write logs\java.*.log in cp1252.
            # console.level=warn: the full log is E:\TEMP\app_data_gov.log, stdout keeps warnings + crashes only.
            Args = '-Xms2g -Xmx12g -XX:SoftMaxHeapSize=6g -XX:+UseZGC -XX:+ExitOnOutOfMemoryError -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -Dstderr.encoding=UTF-8 -Ddatagov.console.level=warn -Xlog:gc*:file=../logs/gc.log:time,uptime,level,tags:filecount=5,filesize=20m -cp datagov-2.0.0-jar-with-dependencies.jar vnpt.coe.bigdata.Application'
            WorkDir = 'C:\app_datagov\java'
            ProcessName = 'java.exe'; Match = '*vnpt.coe.bigdata.Application*'; Exclude = '*dg-staging*'
            SwapJar = 'datagov-2.0.0-jar-with-dependencies.jar'
            WaitTcp = '127.0.0.1:1521'
            Ready = @{ Type = 'subscriber'; Channel = 'SubToDB' }; ReadyTimeoutSec = 180
        }
        @{
            Name = 'authorcache'; Stage = 2
            # Node 24 LTS, portable (C:\tools). Rollback: Exe = 'node' (system Node 22) for the 3 Node services.
            Exe = 'C:\tools\node-v24.22.3-win-x64\node.exe'; Args = 'AuthorCache.js'; WorkDir = 'C:\app_datagov'
            ProcessName = 'node.exe'; Match = '*AuthorCache*'; Exclude = '*dg-staging*'
            Ready = @{ Type = 'subscriber'; Channel = 'SubCliLoad' }; ReadyTimeoutSec = 30
        }
        @{
            Name = 'globalstore'; Stage = 2
            Exe = 'C:\tools\node-v24.22.3-win-x64\node.exe'; Args = 'globalStore_NoLDAP.js'; WorkDir = 'C:\app_datagov'
            ProcessName = 'node.exe'; Match = '*globalStore_NoLDAP*'; Exclude = '*dg-staging*'
            Ready = @{ Type = 'subscriber'; Channel = 'SubCheckUser' }; ReadyTimeoutSec = 30
        }
        @{
            Name = 'lineage'; Stage = 2
            Exe = '{Python}'; Args = 'pubsublineage.py'; WorkDir = 'C:\app_datagov\service\PubSubLineage'
            ProcessName = 'python.exe'; Match = '*pubsublineage.py*'
            WaitTcp = '127.0.0.1:1521'
            Ready = @{ Type = 'subscriber'; Channel = 'pubsub_lineage_channel_in' }; ReadyTimeoutSec = 60
        }
        @{
            Name = 'studio'; Stage = 2
            Exe = '{Python}'; Args = '-m Ora2SrCompiler.cli studio-server --port 8095'; WorkDir = 'C:\app_datagov\service'
            ProcessName = 'python.exe'; Match = '*studio-server*'
            WaitTcp = '127.0.0.1:1521'
            Ready = @{ Type = 'http'; Url = 'http://127.0.0.1:8095/api/studio/health'; AnyStatus = $true }; ReadyTimeoutSec = 60
        }
        @{
            # Last: at startup it publishes the cache reload, which needs java + authorcache + globalstore listening.
            Name = 'web'; Stage = 3
            Exe = 'C:\tools\node-v24.22.3-win-x64\node.exe'; Args = 'index.js'; WorkDir = 'C:\app_datagov'
            ProcessName = 'node.exe'; MatchRegex = 'node(\.exe)?["\s]+([^"]*\\)?index(\.js)?("|\s|$)'; Exclude = '*dg-staging*'
            Ready = @{ Type = 'http'; Url = 'http://127.0.0.1:8080/' }; ReadyTimeoutSec = 60
        }
    )
}
