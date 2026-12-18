#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo ""
echo "=== VoltYatra Phase-2 Setup (StrawHats · HWA26-VEEM) ==="

if [ ! -f ".env" ]; then
  cp ".env.example" ".env"
  echo "Created .env from .env.example"
fi

if [ ! -d "server/node_modules" ]; then
  echo "Installing server dependencies..."
  npm --prefix server install
fi

if [ ! -d "client/node_modules" ]; then
  echo "Installing client dependencies..."
  npm --prefix client install
fi

if [ ! -f "client/dist/index.html" ]; then
  echo "Building frontend..."
  npm --prefix client run build
fi

echo ""
echo "Starting VoltYatra at http://localhost:${PORT:-4000} ..."
node server/src/index.js
