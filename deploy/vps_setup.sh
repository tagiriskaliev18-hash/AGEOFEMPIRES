#!/usr/bin/env bash
set -euo pipefail

# ŌKAMI: Эпоха Сёгуната — Ubuntu 24.04 LTS VPS One-Shot Setup
# Usage:
#   sudo bash vps_setup.sh
#   sudo DOMAIN=okami.example.com bash vps_setup.sh

if [[ "${EUID}" -ne 0 ]]; then
  echo "Ошибка: запустите скрипт с правами root (sudo bash $0)." >&2
  exit 1
fi

APP_DIR="/opt/okami-shogun"
REPO_URL="https://github.com/tagiriskaliev18-hash/AGEOFEMPIRES.git"
DOMAIN="${DOMAIN:-${1:-}}"

echo "[1/7] Установка системных пакетов и UFW..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git ca-certificates gnupg ufw debian-keyring debian-archive-keyring apt-transport-https

echo "[2/7] Настройка фаервола UFW (порты 22, 80, 443)..."
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "[3/7] Установка Node.js 22 LTS..."
NODE_MAJOR=0
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -v | sed -E 's/^v([0-9]+).*/\1/')"
fi
if [[ "${NODE_MAJOR}" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
NODE_BIN="$(command -v node)"
echo "Node.js: $(${NODE_BIN} -v)"

echo "[4/7] Установка Caddy 2..."
if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

echo "[5/7] Клонирование и сборка игры в ${APP_DIR}..."
if [[ -d "${APP_DIR}/.git" ]]; then
  git -C "${APP_DIR}" fetch --all
  git -C "${APP_DIR}" checkout main
  git -C "${APP_DIR}" pull --ff-only origin main
else
  git clone --branch main --depth 1 "${REPO_URL}" "${APP_DIR}"
fi

cd "${APP_DIR}/game"
npm ci
npm run build

echo "[6/7] Настройка systemd-сервиса okami-server..."
cat >/etc/systemd/system/okami-server.service <<EOF
[Unit]
Description=OKAMI: Age of Shoguns Web & WebSocket Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=PORT=7777
ExecStart=${NODE_BIN} ${APP_DIR}/game/server/mp-server.mjs
Restart=always
RestartSec=3
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

echo "[7/7] Настройка Caddy и запуск сервисов..."
cp "${APP_DIR}/deploy/Caddyfile" /etc/caddy/Caddyfile
mkdir -p /etc/systemd/system/caddy.service.d
if [[ -n "${DOMAIN}" ]]; then
  cat >/etc/systemd/system/caddy.service.d/override.conf <<EOF
[Service]
Environment="DOMAIN=${DOMAIN}"
EOF
else
  rm -f /etc/systemd/system/caddy.service.d/override.conf
fi

systemctl daemon-reload
systemctl enable okami-server caddy
systemctl restart okami-server
systemctl restart caddy

PUBLIC_IP="$(curl -4 -fsS --max-time 3 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
echo ""
echo "============================================================"
echo "  ŌKAMI: Эпоха Сёгуната успешно развёрнута!"
if [[ -n "${DOMAIN}" ]]; then
  echo "  Игра доступна по адресу: https://${DOMAIN}"
else
  echo "  Игра доступна по адресу: http://${PUBLIC_IP}"
fi
echo "  Статус сервера: systemctl status okami-server"
echo "  Обновление:     bash ${APP_DIR}/deploy/update_vps.sh"
echo "============================================================"
