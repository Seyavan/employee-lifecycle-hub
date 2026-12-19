#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# -ne 1 || $EUID -ne 0 ]]; then
  echo 'Run sudo bash deploy/launch.sh YOUR_DNS_NAME in the extracted project directory.'
  exit 1
fi
docker compose version
python3 deploy/setup.py "$1"
# Avoid shell or PowerShell line endings on files used by the database.
if grep -q $'\r' deploy/init.sh; then
  echo 'Use an LF copy of deploy/init.sh from the archive.'
  exit 1
fi
# Persist the tested revision so a QA database switch keeps the build label.
if [[ -d .git ]] && command -v git >/dev/null; then
  revision=$(git -c safe.directory="$PWD" rev-parse --short=12 HEAD)
  if [[ -n "$(git -c safe.directory="$PWD" status --porcelain --untracked-files=normal)" ]]; then
    revision="${revision}-modified"
  fi
  sed -i '/^HUB_BUILD=/d' .env
  echo "HUB_BUILD=$revision" >>.env
fi
docker compose config --quiet
docker compose build web
docker compose up -d --no-build
echo 'Waiting for Keycloak, public HTTPS and the hub.'
for step in $(seq 1 120); do
  if curl --resolve "$1:443:127.0.0.1" --connect-timeout 3 --max-time 6 -fsS "https://$1/health" >/dev/null 2>&1 &&
     [[ "$(curl --resolve "$1:443:127.0.0.1" --connect-timeout 3 --max-time 10 -s -o /dev/null -w '%{http_code}' "https://$1/login")" == '303' ]]; then
    echo "Open https://$1/ in a private window and check the test accounts."
    echo "Application build:"
    curl --resolve "$1:443:127.0.0.1" --max-time 8 -fsS "https://$1/build.txt" 
    exit 0
  fi
  if (( step % 12 == 0 )); then echo "Still starting (check $step of 120)."; fi
  sleep 5
done
echo 'Startup checks did not finish. Inspect the service status and the most recent logs. Keep the same .env and .private directory.'
docker compose ps
exit 1
