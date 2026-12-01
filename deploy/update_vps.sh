#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/okami-shogun}"
if [[ ! -d "${APP_DIR}/.git" ]]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  APP_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
fi

cd "${APP_DIR}"
git pull --ff-only origin main
cd game
npm ci
npm run build
sudo systemctl restart okami-server

echo "Обновление завершено: okami-server перезапущен."
