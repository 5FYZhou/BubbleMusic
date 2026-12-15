@echo off
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install Node 20+ first, then run this file again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo First run: installing dependencies ...
  call npm install
  if errorlevel 1 (
    echo npm install failed. Check the network or run npm install in a terminal.
    pause
    exit /b 1
  )
)

if not exist dist (
  echo Building once ...
  call npm run build
  if errorlevel 1 (
    echo Build failed. Read the first error above.
    pause
    exit /b 1
  )
)

echo Opening http://127.0.0.1:4173/ - close this window to stop.
start "" http://127.0.0.1:4173/
node node_modules\vite\bin\vite.js preview --host 0.0.0.0 --port 4173
pause
