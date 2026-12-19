#!/usr/bin/env bash
# For a fresh Ubuntu Server 24.04 VM only.
set -euo pipefail
. /etc/os-release
if [[ $EUID -ne 0 || $ID != ubuntu || $VERSION_ID != 24.04 ]]; then
  echo 'Run with sudo on Ubuntu Server 24.04 LTS.'
  exit 1
fi
if command -v docker >/dev/null; then
  docker compose version
  echo 'Docker already installed. No package changes.'
  exit 0
fi
if [[ -e /etc/apt/sources.list.d/docker.sources ]]; then
  echo 'Docker package source already present. Check the earlier installation.'
  exit 1
fi
apt-get update
apt-get install -y ca-certificates curl python3 unzip
install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod 0644 /etc/apt/keyrings/docker.asc
cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
docker compose version
