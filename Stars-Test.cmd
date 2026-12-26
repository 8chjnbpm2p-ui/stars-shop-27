@echo off
setlocal
cd /d "%`dp0"
chcp 65001 >nul
set PYTHONUTF8=1
where py.exe >nul 2>nul
if errorlevel 1 (
  python -m retail --open
) else (
  py -3 -m retail --open
)
if errorlevel 1 echo Use Python 3.10 or newer.
pause
