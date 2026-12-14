#!/bin/sh
# Run on the host. Never print passwords or change an existing release environment.
set -eu
umask 077
: "${1:?supply a new absolute environment file outside the code directory}"
case "$1" in /*) ;; *) exit 2 ;; esac
command -v openssl >/dev/null
owner=$(openssl rand -hex 32)
app=$(openssl rand -hex 32)
set -C
{
  printf 'OWNER_DB_PASSWORD=%s\nAPP_DB_PASSWORD=%s\n' "$owner" "$app"
  printf 'WECHAT_MINIPROGRAM_APPID=\nWECHAT_MINIPROGRAM_SECRET=\n'
  printf 'REGISTRY_PREFIX=%s\n' "${REGISTRY_PREFIX:-}"
} > "$1"
