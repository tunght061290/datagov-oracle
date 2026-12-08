@echo off
rem DataGov - single entry point. Usage: datagov start^|stop^|restart^|status^|logs [service...]
rem Services and their options: ops\services.psd1   Logs: logs\   Guide: ops\README.md
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0ops\datagov.ps1" %*
