@echo off
cd /d "%~dp0.."
node local\server.mjs
if errorlevel 1 pause
