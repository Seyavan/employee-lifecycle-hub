#!/usr/bin/env bash
# A supervisor can isolate manual runs without deleting the shared demo.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  demo)
    export HUB_DATABASE=hub HUB_SEED=demo
    ;;
  maya|hire)
    export HUB_SEED="$1"
    HUB_DATABASE="qa_$(date -u +%Y%m%d%H%M%S)_$RANDOM"
    export HUB_DATABASE
    docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d postgres \
      -v fixture="$HUB_DATABASE" <<'SQL'
CREATE DATABASE :"fixture" OWNER hub;
REVOKE CONNECT ON DATABASE :"fixture" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"fixture" TO hub;
SQL
    ;;
  *)
    echo 'Choose maya (E104 exists), hire (no E104) or demo (original database).'
    exit 1
    ;;
esac
# A new web process drops all old sessions. Keycloak and the other databases stay intact.
docker compose up -d --no-deps --force-recreate web
echo "Selected $HUB_DATABASE. All users must sign in again. Check /health before testing."

