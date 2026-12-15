@echo off
cd /d "%~dp0"
node scripts/start.mjs app %*
if errorlevel 1 pause
