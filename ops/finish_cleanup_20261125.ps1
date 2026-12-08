# Finish the 2026-11-25 folder cleanup. Run ONCE from an elevated PowerShell (Run as administrator):
#   powershell -ExecutionPolicy Bypass -File C:\app_datagov\ops\finish_cleanup_20261125.ps1
# 1. deletes service\PubSubLineage\venv (Python 3.10, retired; its files are readable but only deletable with admin rights)
#    after checking that the archive copy on E: has the same number of files;
# 2. commits ONLY the cleanup on the current branch (no push): moved/removed files, SQL\baseline, README.md, .gitignore,
#    ops\tools, service\requirements.txt, .env.example, ops docs/config. Other uncommitted work stays uncommitted.
$ErrorActionPreference = 'Stop'
$root = 'C:\app_datagov'
$arch = 'E:\DATAGOV_ARCHIVE\app_datagov_cleanup_20261125'
Set-Location $root
$id = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this script from an elevated PowerShell (Run as administrator).'
}
function G { & git -c safe.directory=C:/app_datagov @args; if ($LASTEXITCODE -ne 0) { throw "git $args failed ($LASTEXITCODE)" } }

# ---- 1. old venv
$venv = Join-Path $root 'service\PubSubLineage\venv'
if (Test-Path $venv) {
    $n1 = (Get-ChildItem $venv -Recurse -File -Force | Measure-Object).Count
    $n2 = (Get-ChildItem (Join-Path $arch 'service\PubSubLineage\venv') -Recurse -File -Force | Measure-Object).Count
    if ($n1 -ne $n2) { throw "archive copy of venv has ${n2} files, source has ${n1} - not deleting" }
    Remove-Item $venv -Recurse -Force
    Add-Content (Join-Path $arch 'manifest.csv') ('service/PubSubLineage/venv,"Python 3.10 venv, retired 2026-11-20 (services use venv31317)",' + (Get-Date -Format s))
    Write-Host "deleted $venv ($n1 files, copy in the archive)"
}

# ---- 2. commit the cleanup only
if (G diff --cached --name-only) { throw 'Something is already staged: commit or unstage it first.' }
$paths = @(Import-Csv (Join-Path $arch 'manifest.csv') | ForEach-Object { $_.path }) | Where-Object { $_ -notlike 'backup/*' }
$paths += @('service/PubSubLineage/venv', 'service/PubSubLineage/__pycache__',
            'SQL/baseline', 'SQL/0001_CREATE_TABLES.sql', 'SQL/0003_PROC_RUN.sql', 'SQL/20260415_PKG_VNPT_SEC_CREATE_VIEW.sql',
            'SQL/GEN_SQL_DATAMAN_13APR2022_V1.0.SQL', 'README.md', '.gitignore', 'ops/tools', 'ops/finish_cleanup_20261125.ps1',
            'ops/README.md', 'ops/services.psd1', 'ops/staging/staging.psd1', 'service/requirements.txt',
            'service/PubSubLineage/.env.example')
# every manifest path is gone from disk, so "add -A" on it stages only its deletion; a path git never tracked just warns
$eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
foreach ($p in $paths) { & git -c safe.directory=C:/app_datagov add -A -- $p 2>&1 | Out-Null }
$ErrorActionPreference = $eap
# keep the lineage credentials on disk, stop tracking them
G rm --cached --ignore-unmatch --quiet -- service/PubSubLineage/.env
# never commit secrets / binaries
$bad = G diff --cached --name-only | Where-Object { $_ -match '(ParamJdbc\.properties|(^|/)\.env$|\.jar$|ora2sr\.ini$|studio_internal_key)' -and (Test-Path $_) }
if ($bad) { G reset -q; throw "refusing to commit: $($bad -join ', ')" }
$count = (G diff --cached --name-only | Measure-Object).Count
$msg = @"
chore: clean up the repository (2026-11-25)

Moved out of the working tree (copy + manifest + restore.ps1 in E:\DATAGOV_ARCHIVE\app_datagov_cleanup_20261125):
- legacy LDAP/OAuth variant (globalStore.js with hard-coded third-party credentials, node_LDAP, CheckLDAP), test files and
  logs at the root, run_*.bat shims, genPassword.bat (replaced by ops\tools\gen-password.cmd using the production jar)
- ~100 loose pre-Maven .class files, java\src, templates and test output in java\ (runtime = jar + ParamJdbc.properties)
- Python 3.10 venv and cp310 wheels (service\requirements.txt = pip freeze of venv31317), compile-batch output (golden*)
- public\: folders that are not served (dist, switch, webfonts, template download), backups/tests/prototypes and JS/CSS
  libraries no page loads (all 111 asset URLs of the live pages answer 200)
- one-shot ops scripts that already ran
Also: SQL\baseline for the original scripts, root README.md (layout + conventions), .gitignore for generated/local files,
service\PubSubLineage\.env no longer tracked (.env.example added), staging uses venv31317.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
"@
G commit -q -m $msg
Write-Host "committed $count paths on $(G branch --show-current) (not pushed)"
