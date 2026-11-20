@echo off
rem Closeth setup: dubbelklik dit bestand. Extra opties worden doorgegeven (bv. setup.cmd -Tunnel).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
if errorlevel 1 pause
