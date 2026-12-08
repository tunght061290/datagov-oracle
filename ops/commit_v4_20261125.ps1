#requires -Version 5.1
<#
.SYNOPSIS
  Commit rieng phan VNPT DataGov v4 + Round 7 UI/UX/Search/Excel/Pagination.
  Tu dong loai tru file mat khau/cau hinh (ParamJdbc.properties, .env), file .jar va .vscode/settings.json.
.EXAMPLE
  Mo PowerShell bang quyen Administrator roi chay:
  powershell -ExecutionPolicy Bypass -File C:\app_datagov\ops\commit_v4_20261125.ps1
#>

$ErrorActionPreference = 'Stop'

# Kiem tra quyen Administrator vi thu muc .git thuoc so huu Administrators
$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    Write-Host "[LOI] Vui long mo PowerShell bang quyen Administrator (Run as Administrator) roi chay lai lenh nay." -ForegroundColor Red
    exit 1
}

Set-Location "C:\app_datagov"

Write-Host "==> 1. Dang chon cac file ma nguon v4 + Round 7 (bo qua file mat khau & .jar)..." -ForegroundColor Cyan

$pathsToStage = @(
    "SQL/governance_20261120/07_workspace_v3.sql",
    "SQL/governance_20261120/94_rollback_workspace_v3.sql",
    "SQL/governance_20261125",
    "datagov/src/main/java",
    "globalStore_NoLDAP.js",
    "index.js",
    "ops/e2e",
    "public/css",
    "public/html",
    "public/js",
    "service/Ora2SrCompiler",
    "util/socket-handler-lock-record.js",
    "util/studioProxy.js"
)

foreach ($p in $pathsToStage) {
    if (Test-Path $p) {
        git -c safe.directory=C:/app_datagov add -- $p
    }
}

# Bao ve 2 lop: dam bao khong bao gio stage file nhay cam hoac binary lon
$excluded = @(
    ".vscode/settings.json",
    "datagov/src/main/resources/ParamJdbc.properties",
    "java/ParamJdbc.properties",
    "java/datagov-2.0.0-jar-with-dependencies.jar",
    ".env"
)
foreach ($ex in $excluded) {
    git -c safe.directory=C:/app_datagov reset -q HEAD -- $ex 2>$null | Out-Null
}

Write-Host "`n==> 2. Danh sach file sap commit:" -ForegroundColor Cyan
git -c safe.directory=C:/app_datagov status --short

$stagedCount = (git -c safe.directory=C:/app_datagov diff --cached --name-only | Measure-Object).Count
if ($stagedCount -eq 0) {
    Write-Host "`nKhong co thay doi nao can commit (da commit truoc do)." -ForegroundColor Yellow
    exit 0
}

Write-Host "`n==> 3. Dang tao commit ($stagedCount file)..." -ForegroundColor Cyan
git -c safe.directory=C:/app_datagov commit -m "feat(v4): data governance v4, hybrid search, pagination, excel/csv & typography polish"

Write-Host "`n==> 4. Hoan tat! 3 commit gan nhat:" -ForegroundColor Green
git -c safe.directory=C:/app_datagov log -n 3 --oneline
