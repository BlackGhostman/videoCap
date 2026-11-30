@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
set "PATH=C:\Program Files\nodejs;%PATH%"
cd /d "%~dp0"
npx electron .
