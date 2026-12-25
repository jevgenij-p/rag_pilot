#!/usr/bin/env bash
# Ubuntu 26.04 setup (ZenBook laptop or MS-A2 server): Docker Engine + Compose, Node.js, pnpm.
# Run: bash scripts/setup-ubuntu.sh   (requires sudo)
set -euo pipefail

if ! command -v docker >/dev/null; then
  echo ">> Installing Docker Engine (Apache 2.0) from the Docker repository"
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update || { echo "Docker repository is not available for this Ubuntu release — installing docker.io from Ubuntu"; sudo apt-get install -y docker.io docker-compose-v2; }
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin 2>/dev/null || true
  sudo usermod -aG docker "$USER"
  echo "!! Log out and back in for the docker group to take effect"
fi

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo ">> Installing Node.js 24 LTS"
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
command -v pnpm >/dev/null || sudo npm i -g pnpm@11

docker --version; docker compose version; node -v; pnpm -v
echo "Done. Next: cp .env.example .env && edit the keys; docker compose up -d"
