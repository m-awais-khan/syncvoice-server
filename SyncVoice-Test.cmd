@echo off
cd /d "%~dp0"
node scripts/start-desktop-test.mjs %*
if errorlevel 1 pause
