# Commit script for DataGov v5 Modern Transform Pipeline (run in Admin PowerShell)
$ErrorActionPreference = "Stop"
Set-Location "c:\app_datagov"

Write-Host "=== Staging DataGov v5 Modern Transform, Sync & Monitoring files ===" -ForegroundColor Cyan
$files = @(
    "SQL\governance_20261126\01_modern_transform_v5.sql",
    "service\Ora2SrCompiler\catalog.py",
    "service\Ora2SrCompiler\compiler.py",
    "service\Ora2SrCompiler\daily_runner.py",
    "service\Ora2SrCompiler\studio_engine.py",
    "service\Ora2SrCompiler\studio_server.py",
    "service\Ora2SrCompiler\studio_monitor.py",
    "service\Ora2SrCompiler\dg\__init__.py",
    "service\Ora2SrCompiler\dg\core.py",
    "service\Ora2SrCompiler\dg\scheduler.py",
    "service\Ora2SrCompiler\dg\source_sync.py",
    "service\Ora2SrCompiler\dg\transform.py",
    "service\Ora2SrCompiler\dg\params.py",
    "service\Ora2SrCompiler\dg\lineage.py",
    "service\Ora2SrCompiler\dg\search.py",
    "index.js",
    "globalStore_NoLDAP.js",
    "public\html\MainLogin.html",
    "public\html\sql_studio.html",
    "public\html\sql_workspace.html",
    "public\html\studio_monitor.html",
    "public\css\datagov-theme.css",
    "public\css\dg-workspace.css",
    "public\css\dg-ws-ext.css",
    "public\css\sql_studio.css",
    "public\css\sql_workspace.css",
    "public\css\studio_monitor.css",
    "public\js\main\dg-command-palette.js",
    "public\js\main\dg-graph.js",
    "public\js\main\dg-ws-admin.js",
    "public\js\main\dg-ws-govern.js",
    "public\js\main\dg-workspace.js",
    "public\js\studio\sql_studio.js",
    "public\js\studio\studio_monitor.js",
    "ops\commit_v5_20261126.ps1"
)

git add -- $files
git status -s
git commit -m "feat(transform-v5): modern StarRocks daily pipeline (DM_/RPT_, pure-SR @@ vars, Sync Report/His, Source Sync & Monitor)"
Write-Host "=== Commit completed cleanly ===" -ForegroundColor Green
