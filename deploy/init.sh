#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  --set=app_password="$HUB_DB_PASSWORD" --set=auth_password="$KC_DB_PASSWORD" <<'SQL'
CREATE ROLE hub LOGIN PASSWORD :'app_password';
CREATE DATABASE hub OWNER hub;
CREATE ROLE keycloak LOGIN PASSWORD :'auth_password';
CREATE DATABASE keycloak OWNER keycloak;
REVOKE CONNECT ON DATABASE hub FROM PUBLIC;
REVOKE CONNECT ON DATABASE keycloak FROM PUBLIC;
GRANT CONNECT ON DATABASE hub TO hub;
GRANT CONNECT ON DATABASE keycloak TO keycloak;
SQL
