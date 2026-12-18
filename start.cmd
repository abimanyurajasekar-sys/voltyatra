@echo off
cd /d "%~dp0"
echo.
echo === VoltYatra Phase-2 Setup (StrawHats - HWA26-VEEM) ===

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Created .env from .env.example
)

if not exist "server\node_modules" (
  echo Installing server dependencies...
  call npm.cmd --prefix server install
)

if not exist "client\node_modules" (
  echo Installing client dependencies...
  call npm.cmd --prefix client install
)

if not exist "client\dist\index.html" (
  echo Building frontend...
  call npm.cmd --prefix client run build
)

echo.
echo Starting VoltYatra at http://localhost:4000 ...
node server/src/index.js
