# VoltYatra Phase-2 One-Command Setup & Launch (Windows PowerShell)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "`n=== VoltYatra Phase-2 Setup (StrawHats · HWA26-VEEM) ===" -ForegroundColor Cyan

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example (edit optional API keys if desired)." -ForegroundColor Yellow
}

if (-not (Test-Path "server\node_modules")) {
    Write-Host "Installing server dependencies..." -ForegroundColor Green
    npm.cmd --prefix server install
}

if (-not (Test-Path "client\node_modules")) {
    Write-Host "Installing client dependencies..." -ForegroundColor Green
    npm.cmd --prefix client install
}

if (-not (Test-Path "client\dist\index.html")) {
    Write-Host "Building frontend..." -ForegroundColor Green
    npm.cmd --prefix client run build
}

Write-Host "`nStarting VoltYatra at http://localhost:4000 ..." -ForegroundColor Cyan
node server/src/index.js
