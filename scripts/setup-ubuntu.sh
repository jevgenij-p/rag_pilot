#!/usr/bin/env bash
# Подготовка Ubuntu 26.04 (ноутбук ZenBook или сервер MS-A2): Docker Engine + Compose, Node.js, pnpm.
# Запуск: bash scripts/setup-ubuntu.sh   (нужен sudo)
set -euo pipefail

if ! command -v docker >/dev/null; then
  echo ">> Установка Docker Engine (Apache 2.0) из репозитория Docker"
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update || { echo "Репозиторий Docker для этой версии Ubuntu недоступен — ставлю docker.io из Ubuntu"; sudo apt-get install -y docker.io docker-compose-v2; }
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin 2>/dev/null || true
  sudo usermod -aG docker "$USER"
  echo "!! Перелогиньтесь, чтобы группа docker применилась"
fi

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo ">> Установка Node.js 24 LTS"
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
command -v pnpm >/dev/null || sudo npm i -g pnpm@11

docker --version; docker compose version; node -v; pnpm -v
echo "Готово. Далее: cp .env.example .env && отредактируйте ключи; docker compose up -d"
