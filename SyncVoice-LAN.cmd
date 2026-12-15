@echo off
cd /d "%~dp0"
node scripts/start.mjs app --mode=lan %*
if errorlevel 1 pause
