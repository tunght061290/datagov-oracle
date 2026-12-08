# Isolated staging stack for testing upgrades/UI before production (see ops\staging\README.md).
#   powershell -File ops\datagov.ps1 -Config ops\staging\staging.psd1 start|stop|status
# Own Redis (6380, a snapshot of production), own web port (8081), Java with schedulers OFF.
# Every command line carries the marker "dg-staging", which the production config excludes, so the
# production supervisor/watchdog never adopts or kills a staging process (and vice versa).
# Java still talks to the production Oracle/StarRocks: use staging for reads and UI checks only.
@{
    Root      = 'C:\app_datagov_stage'
    LogDir    = 'C:\app_datagov_stage\logs'
    RedisCli  = 'C:\Redis\redis-cli.exe'
    RedisPort = 6380
    Watchdog  = $false
    Python    = 'C:\app_datagov\service\PubSubLineage\venv31317\Scripts\python.exe'   # same venv as production (venv313 retired 2026-11-25)

    Services = @(
        @{
            Name = 'redis'; Stage = 1
            Exe = 'C:\Redis\redis-server.exe'; Args = 'C:\app_datagov_stage\redis\redis.staging.conf'; WorkDir = 'C:\app_datagov_stage\redis'
            ProcessName = 'redis-server.exe'; Match = '*redis.staging.conf*'
            Ready = @{ Type = 'redis' }; ReadyTimeoutSec = 30
            StopWith = 'redis-shutdown'
        }
        @{
            Name = 'java'; Stage = 2
            Exe = 'C:\tools\jdk-25.0.5+8\bin\java.exe'
            Args = '-Xms512m -Xmx2g -XX:+UseZGC -Ddg-staging=1 -Ddatagov.redis.port=6380 -Ddatagov.noSchedulers=true -Ddatagov.log.dir=C:/app_datagov_stage/logs -Ddatagov.console.level=warn -Dfile.encoding=UTF-8 -cp C:\app_datagov_stage\java\datagov.jar vnpt.coe.bigdata.Application'
            WorkDir = 'C:\app_datagov_stage\java'
            ProcessName = 'java.exe'; Match = '*dg-staging*vnpt.coe.bigdata.Application*'
            WaitTcp = '127.0.0.1:1521'
            Ready = @{ Type = 'subscriber'; Channel = 'SubToDB' }; ReadyTimeoutSec = 180
        }
        @{
            Name = 'authorcache'; Stage = 2
            Exe = 'C:\tools\node-v24.22.3-win-x64\node.exe'; Args = 'C:\app_datagov_stage\AuthorCache.js --dg-staging'; WorkDir = 'C:\app_datagov_stage'
            ProcessName = 'node.exe'; Match = '*app_datagov_stage\AuthorCache.js*dg-staging*'
            Env = @{ DG_REDIS_PORT = '6380'; DG_NODE_LOG_DIR = 'C:\app_datagov_stage\logs\node' }
            Ready = @{ Type = 'subscriber'; Channel = 'SubCliLoad' }; ReadyTimeoutSec = 30
        }
        @{
            Name = 'globalstore'; Stage = 2
            Exe = 'C:\tools\node-v24.22.3-win-x64\node.exe'; Args = 'C:\app_datagov_stage\globalStore_NoLDAP.js --dg-staging'; WorkDir = 'C:\app_datagov_stage'
            ProcessName = 'node.exe'; Match = '*app_datagov_stage\globalStore_NoLDAP.js*dg-staging*'
            Env = @{ DG_REDIS_PORT = '6380'; DG_NODE_LOG_DIR = 'C:\app_datagov_stage\logs\node' }
            Ready = @{ Type = 'subscriber'; Channel = 'SubCheckUser' }; ReadyTimeoutSec = 30
        }
        @{
            Name = 'web'; Stage = 3
            Exe = 'C:\tools\node-v24.22.3-win-x64\node.exe'; Args = 'C:\app_datagov_stage\index.js --dg-staging'; WorkDir = 'C:\app_datagov_stage'
            ProcessName = 'node.exe'; Match = '*app_datagov_stage\index.js*dg-staging*'
            Env = @{ DG_REDIS_PORT = '6380'; DG_WEB_PORT = '8081'; DG_NODE_LOG_DIR = 'C:\app_datagov_stage\logs\node' }
            Ready = @{ Type = 'http'; Url = 'http://127.0.0.1:8081/' }; ReadyTimeoutSec = 60
        }
    )
}
